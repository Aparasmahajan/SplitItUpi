import { buildCategoriser } from "../domain/categorise";
import { checkBill, checkSaved, type PaidGroupExpense } from "../domain/checks";
import { buildDashboard, type Entry } from "../domain/dashboard";
import { monthOf, today } from "../domain/dates";
import { sum, toPaise, toRupees } from "../domain/money";
import { splitExpense } from "../domain/split";
import { badRequest, notFound } from "../errors";
import { budgetsInput, checkInput, parse, spendInput } from "../input";
import type { Store } from "../store/store";
import type { Expense, Group, Spend } from "../types";
import { getMember } from "./people";

async function spendsOf(store: Store, memberId: string) {
  const { members, spends } = await store.read("members", "spends");
  if (!members.some((m) => m.id === memberId)) throw notFound("Person");
  return spends.filter((s) => s.memberId === memberId);
}

export async function listSpends(store: Store, memberId: string, month: string | null) {
  return (await spendsOf(store, memberId))
    .filter((s) => !month || monthOf(s.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

function spendFields(body: unknown, history: Spend[]) {
  const input = parse(spendInput, body);
  const suggest = buildCategoriser(history);
  const items = input.items.map((i) => ({
    ...i,
    category: i.category ?? suggest(i.name, input.merchant).category,
  }));
  const paise = sum(items.map((i) => toPaise(i.amount)));
  if (paise <= 0) throw badRequest("The bill total must be more than zero");
  return { ...input, items, amount: toRupees(paise) };
}

export async function createSpend(store: Store, memberId: string, body: unknown) {
  const history = await spendsOf(store, memberId);
  const now = new Date().toISOString();
  const spend: Spend = {
    id: crypto.randomUUID(),
    memberId,
    ...spendFields(body, history),
    createdAt: now,
    updatedAt: now,
  };
  await store.insert("spends", [spend]);
  return spend;
}

export async function getSpend(store: Store, id: string) {
  const { spends } = await store.read("spends");
  const spend = spends.find((s) => s.id === id);
  if (!spend) throw notFound("Bill");
  return spend;
}

export async function updateSpend(store: Store, id: string, body: unknown) {
  const { spends } = await store.read("spends");
  const old = spends.find((s) => s.id === id);
  if (!old) throw notFound("Bill");
  const history = spends.filter((s) => s.memberId === old.memberId);
  const spend: Spend = {
    ...old,
    ...spendFields(body, history),
    updatedAt: new Date().toISOString(),
  };
  await store.update("spends", spend);
  return spend;
}

export async function deleteSpend(store: Store, id: string) {
  await getSpend(store, id);
  await store.remove("spends", [id]);
}

/** Group expenses this person paid for in full, to catch the same bill being entered twice. */
function paidInGroups(memberId: string, groups: Group[], expenses: Expense[]): PaidGroupExpense[] {
  const names = new Map(groups.map((g) => [g.id, g.name]));
  return expenses
    .filter((e) => e.paidBy === memberId)
    .map((e) => ({
      groupName: names.get(e.groupId) ?? "a group",
      description: e.description,
      amount: e.amount,
      date: e.date,
    }));
}

/** Suggests a category for every item and lists anything that looks wrong. Saves nothing. */
export async function checkSpend(store: Store, memberId: string, body: unknown) {
  const input = parse(checkInput, body);
  const { members, spends, groups, expenses } = await store.read("members", "spends", "groups", "expenses");
  if (!members.some((m) => m.id === memberId)) throw notFound("Person");
  const history = spends.filter((s) => s.memberId === memberId);
  const suggest = buildCategoriser(history);
  const items = input.items.map((i) => ({
    ...i,
    category: i.category ?? suggest(i.name, input.merchant).category,
  }));
  const bill = { ...input, items, amount: toRupees(sum(items.map((i) => toPaise(i.amount)))) };
  return {
    suggestions: input.items.map((i) => suggest(i.name, input.merchant)),
    checks: checkBill(bill, history, paidInGroups(memberId, groups, expenses), today()),
  };
}

/** This person's part of each group expense, so category lists add up to the dashboard. */
export async function listGroupShares(store: Store, memberId: string, month: string) {
  const { members, groups, expenses } = await store.read("members", "groups", "expenses");
  if (!members.some((m) => m.id === memberId)) throw notFound("Person");
  const names = new Map(groups.map((g) => [g.id, g.name]));
  return expenses
    .filter((e) => monthOf(e.date) === month)
    .flatMap((e) => {
      const share = splitExpense(toPaise(e.amount), e.splitType, e.participants).get(memberId);
      if (!share) return [];
      return [{
        expenseId: e.id,
        groupId: e.groupId,
        groupName: names.get(e.groupId) ?? "",
        description: e.description,
        category: e.category,
        date: e.date,
        amount: toRupees(share),
      }];
    });
}

export async function getDashboard(store: Store, memberId: string, month: string) {
  const data = await store.read("members", "spends", "budgets", "expenses");
  if (!data.members.some((m) => m.id === memberId)) throw notFound("Person");
  const spends = data.spends.filter((s) => s.memberId === memberId);

  const entries: Entry[] = spends.flatMap((s) =>
    s.items.map((i) => ({
      date: s.date,
      paise: toPaise(i.amount),
      name: i.name,
      category: i.category,
      source: "personal" as const,
    })),
  );
  for (const e of data.expenses) {
    const share = splitExpense(toPaise(e.amount), e.splitType, e.participants).get(memberId);
    if (share) {
      entries.push({ date: e.date, paise: share, name: e.description, category: e.category, source: "group" });
    }
  }

  const inMonth = spends.filter((s) => monthOf(s.date) === month);
  return {
    ...buildDashboard(entries, data.budgets.filter((b) => b.memberId === memberId), month, today()),
    billCount: inMonth.length,
    checks: checkSaved(inMonth, spends),
  };
}

export async function getBudgets(store: Store, memberId: string) {
  await getMember(store, memberId);
  const { budgets } = await store.read("budgets");
  return budgets
    .filter((b) => b.memberId === memberId)
    .map(({ category, limit }) => ({ category, limit }));
}

/** Replaces all of this person's budgets. A limit of 0 removes that budget. */
export async function setBudgets(store: Store, memberId: string, body: unknown) {
  const input = parse(budgetsInput, body);
  await getMember(store, memberId);
  const { budgets } = await store.read("budgets");
  const old = budgets.filter((b) => b.memberId === memberId).map((b) => b.id);
  const now = new Date().toISOString();
  const wanted = new Map(input.budgets.filter((b) => b.limit > 0).map((b) => [b.category, b.limit]));
  await store.insert(
    "budgets",
    [...wanted].map(([category, limit]) => ({
      id: crypto.randomUUID(),
      memberId,
      category,
      limit,
      updatedAt: now,
    })),
  );
  // Removed last: if this fails, the old limits are still there rather than none at all.
  await store.remove("budgets", old);
  return getBudgets(store, memberId);
}
