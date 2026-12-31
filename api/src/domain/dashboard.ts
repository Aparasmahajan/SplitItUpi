import type { Budget, Category } from "../types";
import { itemKey } from "./categorise";
import { addMonths, dayOf, daysInMonth, formatMonth, monthOf } from "./dates";
import { formatRupees, sum, toPaise, toRupees } from "./money";

/** One thing money was spent on: a bill's line item, or this person's share of a group expense. */
export type Entry = {
  date: string;
  paise: number;
  name: string;
  category: Category;
  source: "personal" | "group";
};

const TREND_MONTHS = 6;
const TOP_ITEMS = 10;
const MAX_INSIGHTS = 4;
/** Paid once a month, so they must not be stretched over the days still to come. */
const FIXED: ReadonlySet<Category> = new Set<Category>(["Rent", "Bills"]);

const total = (entries: Entry[]) => sum(entries.map((e) => e.paise));

function totalsBy<K>(entries: Entry[], key: (e: Entry) => K): Map<K, number> {
  const totals = new Map<K, number>();
  for (const e of entries) totals.set(key(e), (totals.get(key(e)) ?? 0) + e.paise);
  return totals;
}

type ItemTotal = { name: string; category: Category; paise: number; times: number };

function itemTotals(entries: Entry[]): ItemTotal[] {
  const items = new Map<string, ItemTotal>();
  for (const e of entries) {
    if (e.paise <= 0) continue; // discounts are not something you bought
    const key = itemKey(e.name);
    const item = items.get(key);
    if (item) {
      item.paise += e.paise;
      item.times += 1;
    } else {
      items.set(key, { name: e.name, category: e.category, paise: e.paise, times: 1 });
    }
  }
  return [...items.values()].sort((a, b) => b.paise - a.paise);
}

export function buildDashboard(entries: Entry[], budgets: Budget[], month: string, today: string) {
  const inMonth = (m: string) => entries.filter((e) => monthOf(e.date) === m);
  const now = inMonth(month);
  const before = inMonth(addMonths(month, -1));
  const isCurrent = month === monthOf(today);
  // Compare the 1st to the 12th with the 1st to the 12th, not with a whole month.
  const beforeSamePeriod = isCurrent ? before.filter((e) => dayOf(e.date) <= dayOf(today)) : before;

  const spent = total(now);
  const byCategory = totalsBy(now, (e) => e.category);
  const beforeByCategory = totalsBy(beforeSamePeriod, (e) => e.category);
  const limits = new Map(budgets.map((b) => [b.category, toPaise(b.limit)]));
  const categories = [...new Set([...byCategory.keys(), ...limits.keys()])]
    .map((category) => ({ category, paise: byCategory.get(category) ?? 0, limit: limits.get(category) ?? null }))
    .sort((a, b) => b.paise - a.paise);
  const items = itemTotals(now);
  const byMonth = totalsBy(entries, (e) => monthOf(e.date));

  return {
    month,
    total: toRupees(spent),
    groupShare: toRupees(total(now.filter((e) => e.source === "group"))),
    previousTotal: toRupees(total(beforeSamePeriod)),
    previousIsPartial: isCurrent,
    categories: categories.map((c) => ({
      category: c.category,
      amount: toRupees(c.paise),
      previousAmount: toRupees(beforeByCategory.get(c.category) ?? 0),
      limit: c.limit === null ? null : toRupees(c.limit),
    })),
    items: items.slice(0, TOP_ITEMS).map((i) => ({
      name: i.name,
      category: i.category,
      amount: toRupees(i.paise),
      times: i.times,
    })),
    trend: Array.from({ length: TREND_MONTHS }, (_, i) => {
      const m = addMonths(month, i - TREND_MONTHS + 1);
      return { month: m, total: toRupees(byMonth.get(m) ?? 0) };
    }),
    insights: insights({ now, categories, beforeByCategory, items, month, today, isCurrent }),
  };
}

function insights(d: {
  now: Entry[];
  categories: { category: Category; paise: number; limit: number | null }[];
  beforeByCategory: Map<Category, number>;
  items: ItemTotal[];
  month: string;
  today: string;
  isCurrent: boolean;
}): string[] {
  if (d.now.length === 0) return [];
  const lines: string[] = [];

  const overBy = (c: { paise: number; limit: number | null }) => c.paise - (c.limit ?? 0);
  for (const { category, paise, limit } of [...d.categories].sort((a, b) => overBy(b) - overBy(a))) {
    if (!limit || paise < limit * 0.8) continue;
    lines.push(
      paise > limit
        ? `${category} is ${formatRupees(paise - limit)} over its ${formatRupees(limit)} budget.`
        : `${category} has ${formatRupees(limit - paise)} left of its ${formatRupees(limit)} budget.`,
    );
  }

  const period = d.isCurrent
    ? `by this day in ${formatMonth(addMonths(d.month, -1))}`
    : `in ${formatMonth(addMonths(d.month, -1))}`;
  const change = d.categories
    .map((c) => ({ ...c, before: d.beforeByCategory.get(c.category) ?? 0 }))
    .filter((c) => c.before > 0 && Math.abs(c.paise - c.before) >= Math.max(50_000, c.before * 0.25))
    .sort((a, b) => Math.abs(b.paise - b.before) - Math.abs(a.paise - a.before))[0];
  if (change) {
    const diff = change.paise - change.before;
    lines.push(
      `${change.category} is ${diff > 0 ? "up" : "down"} ${formatRupees(Math.abs(diff))}: ${formatRupees(change.paise)}, against ${formatRupees(change.before)} ${period}.`,
    );
  }

  const day = dayOf(d.today);
  const length = daysInMonth(d.month);
  if (d.isCurrent && day >= 7 && day < length) {
    const fixed = total(d.now.filter((e) => FIXED.has(e.category)));
    const daily = (total(d.now) - fixed) / day;
    lines.push(`At this pace ${formatMonth(d.month)} ends at about ${formatRupees(fixed + daily * length)}.`);
  }

  const habit = d.items.filter((i) => i.times >= 4).sort((a, b) => b.times - a.times)[0];
  if (habit) lines.push(`You bought ${habit.name} ${habit.times} times, ${formatRupees(habit.paise)} in total.`);

  return lines.slice(0, MAX_INSIGHTS);
}
