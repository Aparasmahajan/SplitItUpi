import { netBalances, settleUp, type Transfer } from "../domain/balances";
import { buildCategoriser } from "../domain/categorise";
import { sum, toPaise, toRupees } from "../domain/money";
import { splitExpense } from "../domain/split";
import { upiLink } from "../domain/upi";
import { badRequest, conflict, notFound } from "../errors";
import { addMembersInput, expenseInput, groupInput, groupPatch, parse, settlementInput } from "../input";
import type { Store } from "../store/store";
import type { Expense, Member, Settlement } from "../types";

const newestFirst = <T extends { date: string; createdAt: string }>(rows: T[]) =>
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

export function describeTransfers(transfers: Transfer[], members: Member[], groupName: string) {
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

async function load(store: Store, id: string) {
  const data = await store.read("members", "groups", "groupMembers", "expenses", "settlements");
  const group = data.groups.find((g) => g.id === id);
  if (!group) throw notFound("Group");
  const memberships = data.groupMembers.filter((m) => m.groupId === id);
  const memberIds = memberships.map((m) => m.memberId);
  const expenses = data.expenses.filter((e) => e.groupId === id);
  const settlements = data.settlements.filter((s) => s.groupId === id);
  return {
    group,
    memberships,
    members: data.members.filter((m) => memberIds.includes(m.id)),
    allMembers: data.members,
    expenses,
    settlements,
    net: netBalances(memberIds, expenses, settlements),
  };
}

export async function listGroups(store: Store, memberId: string | null) {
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
        ...(memberId ? { myNet: toRupees(net.get(memberId) ?? 0) } : {}),
      };
    })
    .filter((g) => !memberId || g.memberIds.includes(memberId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getBundle(store: Store, id: string) {
  const { group, members, allMembers, expenses, settlements, net } = await load(store, id);
  return {
    ...group,
    members: members.sort((a, b) => a.name.localeCompare(b.name)),
    total: toRupees(sum(expenses.map((e) => toPaise(e.amount)))),
    balances: [...net].map(([memberId, paise]) => ({ memberId, net: toRupees(paise) })),
    settleUps: describeTransfers(settleUp(net), allMembers, group.name),
    expenses: newestFirst(expenses).map(withShares),
    settlements: newestFirst(settlements),
  };
}

export async function getGroup(store: Store, id: string) {
  const { expenses: _expenses, settlements: _settlements, ...detail } = await getBundle(store, id);
  return detail;
}

async function requirePeople(store: Store, ids: string[]) {
  const { members } = await store.read("members");
  const known = new Set(members.map((m) => m.id));
  if (ids.some((id) => !known.has(id))) throw notFound("Person");
}

const memberships = (groupId: string, ids: string[]) =>
  ids.map((memberId) => ({
    id: crypto.randomUUID(),
    groupId,
    memberId,
    createdAt: new Date().toISOString(),
  }));

export async function createGroup(store: Store, body: unknown) {
  const input = parse(groupInput, body);
  const ids = [...new Set(input.memberIds)];
  await requirePeople(store, ids);
  const group = {
    id: crypto.randomUUID(),
    name: input.name,
    description: input.description,
    createdAt: new Date().toISOString(),
  };
  await store.insert("groups", [group]);
  await store.insert("groupMembers", memberships(group.id, ids));
  return getGroup(store, group.id);
}

export async function updateGroup(store: Store, id: string, body: unknown) {
  const patch = parse(groupPatch, body);
  const { group } = await load(store, id);
  await store.update("groups", { ...group, ...patch });
  return getGroup(store, id);
}

export async function deleteGroup(store: Store, id: string) {
  const data = await load(store, id);
  await store.remove("groups", [id]);
  await store.remove("groupMembers", data.memberships.map((m) => m.id));
  await store.remove("expenses", data.expenses.map((e) => e.id));
  await store.remove("settlements", data.settlements.map((s) => s.id));
}

export async function addGroupMembers(store: Store, id: string, body: unknown) {
  const input = parse(addMembersInput, body);
  const { memberships: current } = await load(store, id);
  const fresh = [...new Set(input.memberIds)].filter((m) => !current.some((c) => c.memberId === m));
  await requirePeople(store, fresh);
  await store.insert("groupMembers", memberships(id, fresh));
  return getGroup(store, id);
}

export async function removeGroupMember(store: Store, id: string, memberId: string) {
  const data = await load(store, id);
  const membership = data.memberships.find((m) => m.memberId === memberId);
  if (!membership) throw notFound("Person");
  if (data.net.get(memberId)) throw conflict("Settle this person's balance before removing them");
  await store.remove("groupMembers", [membership.id]);
  return getGroup(store, id);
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

export async function listExpenses(store: Store, groupId: string) {
  return newestFirst((await load(store, groupId)).expenses).map(withShares);
}

export async function createExpense(store: Store, groupId: string, body: unknown) {
  const { memberships: current } = await load(store, groupId);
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

async function findExpense(store: Store, id: string) {
  const { expenses } = await store.read("expenses");
  const expense = expenses.find((e) => e.id === id);
  if (!expense) throw notFound("Expense");
  return expense;
}

export const getExpense = async (store: Store, id: string) => withShares(await findExpense(store, id));

export async function updateExpense(store: Store, id: string, body: unknown) {
  const old = await findExpense(store, id);
  const { memberships: current } = await load(store, old.groupId);
  // People who have left can stay on the expenses they were already part of.
  const allowed = [...current.map((m) => m.memberId), old.paidBy, ...old.participants.map((p) => p.memberId)];
  const expense: Expense = { ...old, ...expenseFields(body, allowed), updatedAt: new Date().toISOString() };
  await store.update("expenses", expense);
  return withShares(expense);
}

export async function deleteExpense(store: Store, id: string) {
  await findExpense(store, id);
  await store.remove("expenses", [id]);
}

/* Settlements */

export async function listSettlements(store: Store, groupId: string) {
  return newestFirst((await load(store, groupId)).settlements);
}

export async function createSettlement(store: Store, groupId: string, body: unknown) {
  const input = parse(settlementInput, body);
  if (input.fromMember === input.toMember) throw badRequest("Choose two different people");
  const { memberships: current } = await load(store, groupId);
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

export async function deleteSettlement(store: Store, id: string) {
  const { settlements } = await store.read("settlements");
  if (!settlements.some((s) => s.id === id)) throw notFound("Payment");
  await store.remove("settlements", [id]);
}
