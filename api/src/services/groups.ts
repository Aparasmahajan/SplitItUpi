import { netBalances, settleUp, type Transfer } from "../domain/balances";
import { buildCategoriser } from "../domain/categorise";
import { sum, toPaise, toRupees } from "../domain/money";
import { splitExpense } from "../domain/split";
import { upiLink } from "../domain/upi";
import { ApiError, badRequest, conflict, notFound } from "../errors";
import { addMembersInput, expenseInput, groupInput, groupPatch, parse, settlementInput } from "../input";
import type { Store } from "../store/store";
import type { Expense, Settlement, User } from "../types";

const newestFirst = <T extends { date: string; createdAt: string }>(rows: T[]) =>
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

export function describeTransfers(transfers: Transfer[], members: Pick<User, "id" | "name" | "upiId">[], groupName: string) {
  const byId = new Map(members.map((m) => [m.id, m]));
  return transfers.map((t) => {
    const to = byId.get(t.to);
    return {
      from: t.from,
      fromName: byId.get(t.from)?.name ?? "Someone",
      to: t.to,
      toName: to?.name ?? "Someone",
      amount: toRupees(t.amount),
      upiLink: to?.upiId
        ? upiLink({ upiId: to.upiId, name: to.name, amount: t.amount, note: `SplitIt ${groupName}` })
        : null,
    };
  });
}

/** People outside the group get the same answer as for a group that doesn't exist. */
async function load(store: Store, me: User, id: string) {
  const data = await store.read("users", "groups", "groupMembers", "expenses", "settlements");
  const group = data.groups.find((g) => g.id === id);
  const memberships = data.groupMembers.filter((m) => m.groupId === id);
  if (!group || !memberships.some((m) => m.memberId === me.id)) throw notFound("Group");
  const memberIds = memberships.map((m) => m.memberId);
  const expenses = data.expenses.filter((e) => e.groupId === id);
  const settlements = data.settlements.filter((s) => s.groupId === id);
  return {
    group,
    memberships,
    // Members of a group see each other's UPI ID, to be able to pay. Nothing else is shared.
    members: data.users
      .filter((u) => memberIds.includes(u.id))
      .map(({ id, username, name, upiId }) => ({ id, username, name, upiId })),
    expenses,
    settlements,
    net: netBalances(memberIds, expenses, settlements),
  };
}

export async function listGroups(store: Store, me: User) {
  const { groups, groupMembers, expenses, settlements } = await store.read(
    "groups", "groupMembers", "expenses", "settlements",
  );
  return groups
    .map((group) => {
      const ids = groupMembers.filter((m) => m.groupId === group.id).map((m) => m.memberId);
      const own = expenses.filter((e) => e.groupId === group.id);
      const net = netBalances(ids, own, settlements.filter((s) => s.groupId === group.id));
      return {
        ...group,
        memberIds: ids,
        total: toRupees(sum(own.map((e) => toPaise(e.amount)))),
        myNet: toRupees(net.get(me.id) ?? 0),
      };
    })
    .filter((g) => g.memberIds.includes(me.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getBundle(store: Store, me: User, id: string) {
  const { group, memberships, members, expenses, settlements, net } = await load(store, me, id);
  const current = new Set(memberships.map((m) => m.memberId));
  return {
    ...group,
    members: members.sort((a, b) => a.name.localeCompare(b.name)),
    total: toRupees(sum(expenses.map((e) => toPaise(e.amount)))),
    balances: [...net]
      .filter(([memberId, paise]) => current.has(memberId) || paise !== 0)
      .map(([memberId, paise]) => ({ memberId, net: toRupees(paise) })),
    settleUps: describeTransfers(settleUp(net), members, group.name),
    expenses: newestFirst(expenses).map(withShares),
    settlements: newestFirst(settlements),
  };
}

export async function getGroup(store: Store, me: User, id: string) {
  const { expenses: _expenses, settlements: _settlements, ...detail } = await getBundle(store, me, id);
  return detail;
}

async function requirePeople(store: Store, ids: string[]) {
  const { users } = await store.read("users");
  const known = new Set(users.map((u) => u.id));
  if (ids.some((id) => !known.has(id))) throw notFound("Person");
}

const memberships = (groupId: string, ids: string[]) =>
  ids.map((memberId) => ({
    id: crypto.randomUUID(),
    groupId,
    memberId,
    createdAt: new Date().toISOString(),
  }));

export async function createGroup(store: Store, me: User, body: unknown) {
  const input = parse(groupInput, body);
  const ids = [...new Set([me.id, ...input.memberIds])];
  await requirePeople(store, ids);
  const group = {
    id: crypto.randomUUID(),
    name: input.name,
    description: input.description,
    createdBy: me.id,
    createdAt: new Date().toISOString(),
  };
  await store.insert("groups", [group]);
  await store.insert("groupMembers", memberships(group.id, ids));
  return getGroup(store, me, group.id);
}

export async function updateGroup(store: Store, me: User, id: string, body: unknown) {
  const patch = parse(groupPatch, body);
  const { group } = await load(store, me, id);
  await store.update("groups", { ...group, ...patch });
  return getGroup(store, me, id);
}

export async function deleteGroup(store: Store, me: User, id: string) {
  const data = await load(store, me, id);
  if (data.group.createdBy !== me.id) throw new ApiError(403, "Only the person who created this group can delete it");
  await store.remove("groups", [id]);
  await store.remove("groupMembers", data.memberships.map((m) => m.id));
  await store.remove("expenses", data.expenses.map((e) => e.id));
  await store.remove("settlements", data.settlements.map((s) => s.id));
}

export async function addGroupMembers(store: Store, me: User, id: string, body: unknown) {
  const input = parse(addMembersInput, body);
  const { memberships: current } = await load(store, me, id);
  const fresh = [...new Set(input.memberIds)].filter((m) => !current.some((c) => c.memberId === m));
  await requirePeople(store, fresh);
  await store.insert("groupMembers", memberships(id, fresh));
  return getGroup(store, me, id);
}

export async function removeGroupMember(store: Store, me: User, id: string, memberId: string) {
  const data = await load(store, me, id);
  const membership = data.memberships.find((m) => m.memberId === memberId);
  if (!membership) throw notFound("Person");
  if (data.net.get(memberId)) throw conflict("Settle this person's balance before removing them");
  await store.remove("groupMembers", [membership.id]);
}

/* Expenses */

const withShares = (e: Expense) => ({
  ...e,
  shares: [...splitExpense(toPaise(e.amount), e.splitType, e.participants)].map(([memberId, paise]) => ({
    memberId,
    amount: toRupees(paise),
  })),
});

function requireInGroup(ids: string[], groupMemberIds: string[]) {
  if (ids.some((id) => !groupMemberIds.includes(id))) {
    throw badRequest("Everyone in this entry must be in the group");
  }
}

const suggest = buildCategoriser([]);

function expenseFields(body: unknown, groupMemberIds: string[]) {
  const input = parse(expenseInput, body);
  requireInGroup([input.paidBy, ...input.participants.map((p) => p.memberId)], groupMemberIds);
  splitExpense(toPaise(input.amount), input.splitType, input.participants); // rejects splits that don't add up
  return { ...input, category: input.category ?? suggest(input.description).category };
}

export async function listExpenses(store: Store, me: User, groupId: string) {
  return newestFirst((await load(store, me, groupId)).expenses).map(withShares);
}

export async function createExpense(store: Store, me: User, groupId: string, body: unknown) {
  const { memberships: current } = await load(store, me, groupId);
  const now = new Date().toISOString();
  const expense: Expense = {
    id: crypto.randomUUID(),
    groupId,
    ...expenseFields(body, current.map((m) => m.memberId)),
    createdAt: now,
    updatedAt: now,
  };
  await store.insert("expenses", [expense]);
  return withShares(expense);
}

async function findExpense(store: Store, me: User, id: string) {
  const { expenses } = await store.read("expenses");
  const expense = expenses.find((e) => e.id === id);
  if (!expense) throw notFound("Expense");
  await load(store, me, expense.groupId); // only for people in its group
  return expense;
}

export const getExpense = async (store: Store, me: User, id: string) =>
  withShares(await findExpense(store, me, id));

export async function updateExpense(store: Store, me: User, id: string, body: unknown) {
  const old = await findExpense(store, me, id);
  const { memberships: current } = await load(store, me, old.groupId);
  // People who have left can stay on the expenses they were already part of.
  const allowed = [...current.map((m) => m.memberId), old.paidBy, ...old.participants.map((p) => p.memberId)];
  const expense: Expense = { ...old, ...expenseFields(body, allowed), updatedAt: new Date().toISOString() };
  await store.update("expenses", expense);
  return withShares(expense);
}

export async function deleteExpense(store: Store, me: User, id: string) {
  await findExpense(store, me, id);
  await store.remove("expenses", [id]);
}

/* Settlements */

export async function listSettlements(store: Store, me: User, groupId: string) {
  return newestFirst((await load(store, me, groupId)).settlements);
}

export async function createSettlement(store: Store, me: User, groupId: string, body: unknown) {
  const input = parse(settlementInput, body);
  if (input.fromMember === input.toMember) throw badRequest("Choose two different people");
  const { memberships: current } = await load(store, me, groupId);
  requireInGroup([input.fromMember, input.toMember], current.map((m) => m.memberId));
  const settlement: Settlement = {
    id: crypto.randomUUID(),
    groupId,
    ...input,
    createdAt: new Date().toISOString(),
  };
  await store.insert("settlements", [settlement]);
  return settlement;
}

export async function deleteSettlement(store: Store, me: User, id: string) {
  const { settlements } = await store.read("settlements");
  const payment = settlements.find((s) => s.id === id);
  if (!payment) throw notFound("Payment");
  await load(store, me, payment.groupId);
  if (payment.fromMember !== me.id && payment.toMember !== me.id) {
    throw new ApiError(403, "Only the two people in a payment can undo it");
  }
  await store.remove("settlements", [id]);
}
