import { netBalances, settleUp, type Transfer } from "../domain/balances";
import { today } from "../domain/dates";
import { sum, toPaise, toRupees } from "../domain/money";
import { upiLink } from "../domain/upi";
import { conflict, notFound } from "../errors";
import { parse, settleInput } from "../input";
import type { Store } from "../store/store";
import type { Settlement, User } from "../types";
import { publicProfile } from "./accounts";

type Part = { groupId: string; groupName: string; transfer: Transfer };

/** Every payment involving this person, from the settle-up plan of each of their groups. */
async function planFor(store: Store, me: User) {
  const data = await store.read("users", "groups", "groupMembers", "expenses", "settlements");
  const parts = new Map<string, Part[]>();
  for (const group of data.groups) {
    const inGroup = (row: { groupId: string }) => row.groupId === group.id;
    const ids = data.groupMembers.filter(inGroup).map((m) => m.memberId);
    if (!ids.includes(me.id)) continue;
    for (const id of ids) if (id !== me.id && !parts.has(id)) parts.set(id, []);
    const net = netBalances(ids, data.expenses.filter(inGroup), data.settlements.filter(inGroup));
    for (const transfer of settleUp(net)) {
      const other = transfer.from === me.id ? transfer.to : transfer.to === me.id ? transfer.from : null;
      if (other) parts.set(other, [...(parts.get(other) ?? []), { groupId: group.id, groupName: group.name, transfer }]);
    }
  }
  return { parts, users: new Map(data.users.map((u) => [u.id, u])) };
}

/** Positive when the other person owes `me`. */
const signed = (me: User, t: Transfer) => (t.to === me.id ? t.amount : -t.amount);

function describe(me: User, id: string, other: User | undefined, parts: Part[]) {
  const net = sum(parts.map((p) => signed(me, p.transfer)));
  const payee = net > 0 ? me : other;
  return {
    ...(other ? publicProfile(other) : { id, username: "", name: "Closed account" }),
    net: toRupees(net),
    /** Pays the other person, or is sent to them as a request. */
    upiLink:
      net !== 0 && payee?.upiId
        ? upiLink({ upiId: payee.upiId, name: payee.name, amount: Math.abs(net), note: "SplitIt settlement" })
        : null,
    upiId: net !== 0 ? (payee?.upiId ?? "") : "",
    groups: parts.map((p) => ({
      groupId: p.groupId,
      name: p.groupName,
      net: toRupees(signed(me, p.transfer)),
    })),
  };
}

/** Everyone this person shares a group with, and one combined balance for each. */
export async function listBalances(store: Store, me: User) {
  const { parts, users } = await planFor(store, me);
  const people = [...parts].map(([id, p]) => describe(me, id, users.get(id), p));
  return {
    owe: toRupees(-sum(people.map((p) => Math.min(toPaise(p.net), 0)))),
    owed: toRupees(sum(people.map((p) => Math.max(toPaise(p.net), 0)))),
    people: people.sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.name.localeCompare(b.name)),
  };
}

export async function getBalance(store: Store, me: User, otherId: string) {
  const { parts, users } = await planFor(store, me);
  const found = parts.get(otherId);
  if (!found) throw notFound("Person");
  return describe(me, otherId, users.get(otherId), found);
}

/**
 * The final settlement with one person: one real payment that clears every group they share.
 * Each group gets its own entry, so its balances and history stay right.
 */
export async function settleWith(store: Store, me: User, otherId: string, body: unknown) {
  const input = parse(settleInput, body);
  const { parts } = await planFor(store, me);
  const found = parts.get(otherId) ?? [];
  if (found.length === 0) throw conflict("You're already settled with this person");
  const net = Math.abs(sum(found.map((p) => signed(me, p.transfer))));
  if (net !== toPaise(input.amount)) throw conflict("The balance has changed. Check the new amount and try again.");

  const createdAt = new Date().toISOString();
  await store.insert(
    "settlements",
    found.map(({ groupId, transfer }): Settlement => ({
      id: crypto.randomUUID(),
      groupId,
      fromMember: transfer.from,
      toMember: transfer.to,
      amount: toRupees(transfer.amount),
      method: input.method,
      reference: input.reference,
      date: today(),
      createdAt,
    })),
  );
  return getBalance(store, me, otherId);
}
