import { suggestForBill } from "../domain/categorise";
import { checkBill, checkSaved, type PaidGroupExpense } from "../domain/checks";
import { buildDashboard, type Entry } from "../domain/dashboard";
import { monthOf, today } from "../domain/dates";
import { sum, toPaise, toRupees } from "../domain/money";
import { splitExpense } from "../domain/split";
import { badRequest, notFound } from "../errors";
import { budgetsInput, checkInput, parse, spendInput } from "../input";
import type { Store } from "../store/store";
import type { Expense, Group, Spend, User } from "../types";

async function spendsOf(store: Store, me: User) {
  const { spends } = await store.read("spends");
  return spends.filter((s) => s.memberId === me.id);
}

export async function listSpends(store: Store, me: User, month: string | null) {
  return (await spendsOf(store, me))
    .filter((s) => !month || monthOf(s.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

function spendFields(body: unknown, history: Spend[]) {
  const input = parse(spendInput, body);
  const suggestions = suggestForBill(history, input.items, input.merchant);
  const items = input.items.map((item, i) => ({ ...item, category: item.category ?? suggestions[i]!.category }));
  const paise = sum(items.map((i) => toPaise(i.amount)));
  if (paise <= 0) throw badRequest("The bill total must be more than zero");
  return { ...input, items, amount: toRupees(paise) };
}

export async function createSpend(store: Store, me: User, body: unknown) {
  const history = await spendsOf(store, me);
  const now = new Date().toISOString();
  const spend: Spend = {
    id: crypto.randomUUID(),
    memberId: me.id,
    ...spendFields(body, history),
    createdAt: now,
    updatedAt: now,
  };
  await store.insert("spends", [spend]);
  return spend;
}

/** Someone else's bill gives the same answer as one that doesn't exist. */
export async function getSpend(store: Store, me: User, id: string) {
  const spend = (await spendsOf(store, me)).find((s) => s.id === id);
  if (!spend) throw notFound("Bill");
  return spend;
}

export async function updateSpend(store: Store, me: User, id: string, body: unknown) {
  const old = await getSpend(store, me, id);
  const spend: Spend = {
    ...old,
    ...spendFields(body, await spendsOf(store, me)),
    updatedAt: new Date().toISOString(),
  };
  await store.update("spends", spend);
  return spend;
}

export async function deleteSpend(store: Store, me: User, id: string) {
  await getSpend(store, me, id);
  await store.remove("spends", [id]);
}

/** Group expenses this person paid for in full, to catch the same bill being entered twice. */
function paidInGroups(userId: string, groups: Group[], expenses: Expense[]): PaidGroupExpense[] {
  const names = new Map(groups.map((g) => [g.id, g.name]));
  return expenses
    .filter((e) => e.paidBy === userId)
    .map((e) => ({
      groupName: names.get(e.groupId) ?? "a group",
      description: e.description,
      amount: e.amount,
      date: e.date,
    }));
}

/** Suggests a category for every item and lists anything that looks wrong. Saves nothing. */
export async function checkSpend(store: Store, me: User, body: unknown) {
  const input = parse(checkInput, body);
  const { spends, groups, expenses } = await store.read("spends", "groups", "expenses");
  const history = spends.filter((s) => s.memberId === me.id);
  const suggestions = suggestForBill(history, input.items, input.merchant);
  const items = input.items.map((item, i) => ({ ...item, category: item.category ?? suggestions[i]!.category }));
  const bill = { ...input, items, amount: toRupees(sum(items.map((i) => toPaise(i.amount)))) };
  return {
    suggestions,
    checks: checkBill(bill, history, paidInGroups(me.id, groups, expenses), today()),
  };
}

/** This person's part of each group expense, so category lists add up to the dashboard. */
export async function listGroupShares(store: Store, me: User, month: string) {
  const { groups, expenses } = await store.read("groups", "expenses");
  const names = new Map(groups.map((g) => [g.id, g.name]));
  return expenses
    .filter((e) => monthOf(e.date) === month)
    .flatMap((e) => {
      const share = splitExpense(toPaise(e.amount), e.splitType, e.participants).get(me.id);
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

export async function getDashboard(store: Store, me: User, month: string) {
  const data = await store.read("spends", "budgets", "expenses");
  const spends = data.spends.filter((s) => s.memberId === me.id);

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
    const share = splitExpense(toPaise(e.amount), e.splitType, e.participants).get(me.id);
    if (share) {
      entries.push({ date: e.date, paise: share, name: e.description, category: e.category, source: "group" });
    }
  }

  const inMonth = spends.filter((s) => monthOf(s.date) === month);
  return {
    ...buildDashboard(entries, data.budgets.filter((b) => b.memberId === me.id), month, today()),
    billCount: inMonth.length,
    checks: checkSaved(inMonth, spends),
  };
}

export async function getBudgets(store: Store, me: User) {
  const { budgets } = await store.read("budgets");
  return budgets
    .filter((b) => b.memberId === me.id)
    .map(({ category, limit }) => ({ category, limit }));
}

/** Replaces all of this person's budgets. A limit of 0 removes that budget. */
export async function setBudgets(store: Store, me: User, body: unknown) {
  const input = parse(budgetsInput, body);
  const { budgets } = await store.read("budgets");
  const old = budgets.filter((b) => b.memberId === me.id).map((b) => b.id);
  const now = new Date().toISOString();
  const wanted = new Map(input.budgets.filter((b) => b.limit > 0).map((b) => [b.category, b.limit]));
  await store.insert(
    "budgets",
    [...wanted].map(([category, limit]) => ({
      id: crypto.randomUUID(),
      memberId: me.id,
      category,
      limit,
      updatedAt: now,
    })),
  );
  // Removed last: if this fails, the old limits are still there rather than none at all.
  await store.remove("budgets", old);
  return getBudgets(store, me);
}
