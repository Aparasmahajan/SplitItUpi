import { netBalances, settleUp } from "../domain/balances";
import { sum, toRupees } from "../domain/money";
import { conflict, notFound } from "../errors";
import { memberInput, memberPatch, parse } from "../input";
import type { Store } from "../store/store";
import { describeTransfers } from "./groups";

export async function listMembers(store: Store) {
  const { members } = await store.read("members");
  return members.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getMember(store: Store, id: string) {
  const { members } = await store.read("members");
  const member = members.find((m) => m.id === id);
  if (!member) throw notFound("Person");
  return member;
}

export async function createMember(store: Store, body: unknown) {
  const input = parse(memberInput, body);
  const member = { id: crypto.randomUUID(), ...input, createdAt: new Date().toISOString() };
  await store.insert("members", [member]);
  return member;
}

export async function updateMember(store: Store, id: string, body: unknown) {
  const patch = parse(memberPatch, body);
  const member = { ...(await getMember(store, id)), ...patch };
  await store.update("members", member);
  return member;
}

export async function deleteMember(store: Store, id: string) {
  await getMember(store, id);
  const { groupMembers, spends, budgets } = await store.read("groupMembers", "spends", "budgets");
  if (groupMembers.some((g) => g.memberId === id)) {
    throw conflict("Remove this person from their groups first");
  }
  const mine = (rows: { id: string; memberId: string }[]) =>
    rows.filter((r) => r.memberId === id).map((r) => r.id);
  await store.remove("spends", mine(spends));
  await store.remove("budgets", mine(budgets));
  await store.remove("members", [id]);
}

export async function memberSummary(store: Store, id: string) {
  const data = await store.read("members", "groups", "groupMembers", "expenses", "settlements");
  if (!data.members.some((m) => m.id === id)) throw notFound("Person");

  const groups = data.groups
    .filter((g) => data.groupMembers.some((m) => m.groupId === g.id && m.memberId === id))
    .map((group) => {
      const net = netBalances(
        data.groupMembers.filter((m) => m.groupId === group.id).map((m) => m.memberId),
        data.expenses.filter((e) => e.groupId === group.id),
        data.settlements.filter((s) => s.groupId === group.id),
      );
      const transfers = settleUp(net).filter((t) => t.from === id || t.to === id);
      return {
        groupId: group.id,
        name: group.name,
        netPaise: net.get(id) ?? 0,
        settleUps: describeTransfers(transfers, data.members, group.name),
      };
    });

  return {
    owe: toRupees(-sum(groups.map((g) => Math.min(g.netPaise, 0)))),
    owed: toRupees(sum(groups.map((g) => Math.max(g.netPaise, 0)))),
    groups: groups.map(({ netPaise, ...g }) => ({ ...g, net: toRupees(netPaise) })),
  };
}
