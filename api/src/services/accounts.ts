import { checkPassword, clearLimit, createToken, hashPassword, limit } from "../auth";
import { netBalances } from "../domain/balances";
import { ApiError, conflict } from "../errors";
import { closeAccountInput, loginInput, parse, passwordInput, profilePatch, signupInput } from "../input";
import type { Store } from "../store/store";
import type { User } from "../types";

/** What a user sees about themselves. */
export const profileOf = ({ id, username, name, upiId, phone, email }: User) => ({
  id, username, name, upiId, phone, email,
});
/** What any logged-in user can find out about someone else. */
export const publicProfile = ({ id, username, name }: User) => ({ id, username, name });

export async function signUp(store: Store, body: unknown, ip: string) {
  const { password, ...input } = parse(signupInput, body);
  limit(`signup:${ip}`, 10);
  const taken = () => conflict("That username is taken");
  if ((await store.read("users")).users.some((u) => u.username === input.username)) throw taken();

  const now = new Date();
  const user: User = {
    id: crypto.randomUUID(),
    ...input,
    phone: "",
    email: "",
    passwordHash: await hashPassword(password),
    passwordChangedAt: now.toISOString(),
    createdAt: now.toISOString(),
  };
  await store.insert("users", [user]);
  // A sheet can't enforce unique names. If two people signed up at once, the first row keeps it.
  const { users } = await store.read("users");
  if (users.find((u) => u.username === user.username)?.id !== user.id) {
    await store.remove("users", [user.id]);
    throw taken();
  }
  return { token: createToken(store, user), user: profileOf(user) };
}

export async function logIn(store: Store, body: unknown, ip: string) {
  const { username, password } = parse(loginInput, body);
  limit(`ip:${ip}`, 50);
  limit(`login:${username}`, 10);
  const { users } = await store.read("users");
  const user = users.find((u) => u.username === username);
  if (!(await checkPassword(password, user?.passwordHash)) || !user) {
    throw new ApiError(400, "Wrong username or password");
  }
  clearLimit(`login:${username}`);
  return { token: createToken(store, user), user: profileOf(user) };
}

export async function updateProfile(store: Store, me: User, body: unknown) {
  const user = { ...me, ...parse(profilePatch, body) };
  await store.update("users", user);
  return profileOf(user);
}

async function confirmPassword(me: User, password: string) {
  limit(`confirm:${me.id}`, 10);
  if (!(await checkPassword(password, me.passwordHash))) throw new ApiError(400, "That isn't your current password");
  clearLimit(`confirm:${me.id}`);
}

/** Logs out every other phone. The new token is for the one that asked. */
export async function changePassword(store: Store, me: User, body: unknown) {
  const input = parse(passwordInput, body);
  await confirmPassword(me, input.currentPassword);
  const now = Date.now();
  const user = {
    ...me,
    passwordHash: await hashPassword(input.newPassword),
    passwordChangedAt: new Date(now).toISOString(),
  };
  await store.update("users", user);
  return { token: createToken(store, user, now) };
}

export async function closeAccount(store: Store, me: User, body: unknown) {
  await confirmPassword(me, parse(closeAccountInput, body).password);
  const { groupMembers, expenses, settlements, spends, budgets } = await store.read(
    "groupMembers", "expenses", "settlements", "spends", "budgets",
  );
  const mine = groupMembers.filter((g) => g.memberId === me.id);
  for (const { groupId } of mine) {
    const inGroup = (row: { groupId: string }) => row.groupId === groupId;
    const net = netBalances([me.id], expenses.filter(inGroup), settlements.filter(inGroup));
    if (net.get(me.id)) throw conflict("Settle up in all your groups before closing your account");
  }
  const ids = (rows: { id: string; memberId: string }[]) => rows.filter((r) => r.memberId === me.id).map((r) => r.id);
  await store.remove("spends", ids(spends));
  await store.remove("budgets", ids(budgets));
  await store.remove("groupMembers", mine.map((m) => m.id));
  // The row is only marked as deleted in the sheet, so blank the personal details first.
  await store.update("users", { ...me, name: "Closed account", upiId: "", phone: "", email: "", passwordHash: "" });
  await store.remove("users", [me.id]);
}

const MAX_RESULTS = 20;

/** Usernames that start with the text come first, then names that contain it. */
export async function searchUsers(store: Store, me: User, search: string) {
  const text = search.trim().toLowerCase().replace(/^@/, "");
  if (text.length < 2) return [];
  const { users } = await store.read("users");
  const rank = (u: User) =>
    u.username === text ? 0 : u.username.startsWith(text) ? 1 : u.name.toLowerCase().includes(text) ? 2 : 3;
  return users
    .filter((u) => u.id !== me.id && rank(u) < 3)
    .sort((a, b) => rank(a) - rank(b) || a.username.localeCompare(b.username))
    .slice(0, MAX_RESULTS)
    .map(publicProfile);
}
