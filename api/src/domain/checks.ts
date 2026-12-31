import type { Spend } from "../types";
import { itemKey } from "./categorise";
import { daysApart, formatDay } from "./dates";
import { formatRupees, toPaise } from "./money";

export type Check = {
  kind: "DUPLICATE" | "GROUP_DUPLICATE" | "UNUSUAL" | "FUTURE_DATE";
  text: string;
  /** The saved bills this is about. */
  spendIds: string[];
};

type Bill = Pick<Spend, "merchant" | "date" | "amount" | "items"> & { id?: string };
export type PaidGroupExpense = { groupName: string; description: string; amount: number; date: string };

const label = (b: Bill) => b.merchant || b.items[0]?.name || "bill";

function looksSame(a: Bill, b: Bill): boolean {
  if (toPaise(a.amount) !== toPaise(b.amount) || daysApart(a.date, b.date) > 1) return false;
  if (a.merchant && b.merchant) return itemKey(a.merchant) === itemKey(b.merchant);
  const items = new Set(a.items.map((i) => itemKey(i.name)));
  return b.items.some((i) => items.has(itemKey(i.name)));
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

const MIN_HISTORY = 3;
const UNUSUAL_FACTOR = 3;
const UNUSUAL_MIN_PAISE = 10_000;

function priceHistory(bills: Bill[]) {
  const prices = new Map<string, { billId?: string; paise: number }[]>();
  for (const bill of bills) {
    for (const item of bill.items) {
      const key = itemKey(item.name);
      const list = prices.get(key) ?? [];
      list.push({ billId: bill.id, paise: toPaise(item.amount) });
      prices.set(key, list);
    }
  }
  return prices;
}

function unusualItems(bill: Bill, prices: ReturnType<typeof priceHistory>): Check[] {
  return bill.items.flatMap((item): Check[] => {
    const past = (prices.get(itemKey(item.name)) ?? [])
      .filter((p) => !bill.id || p.billId !== bill.id)
      .map((p) => p.paise);
    if (past.length < MIN_HISTORY) return [];
    const usual = median(past);
    const paise = toPaise(item.amount);
    if (paise < usual * UNUSUAL_FACTOR || paise - usual < UNUSUAL_MIN_PAISE) return [];
    return [
      {
        kind: "UNUSUAL",
        text: `${item.name} is ${formatRupees(paise)}. You usually pay about ${formatRupees(usual)}.`,
        spendIds: bill.id ? [bill.id] : [],
      },
    ];
  });
}

/** Checks one bill before it is saved. `history` is this person's saved bills. */
export function checkBill(
  bill: Bill,
  history: Spend[],
  groupExpenses: PaidGroupExpense[],
  today: string,
): Check[] {
  const others = history.filter((s) => s.id !== bill.id);
  const checks: Check[] = [];
  if (bill.date > today) {
    checks.push({ kind: "FUTURE_DATE", text: `${formatDay(bill.date)} is in the future.`, spendIds: [] });
  }
  const twin = others.find((s) => looksSame(bill, s));
  if (twin) {
    checks.push({
      kind: "DUPLICATE",
      text: `You already saved ${label(twin)} for ${formatRupees(toPaise(twin.amount))} on ${formatDay(twin.date)}.`,
      spendIds: [twin.id],
    });
  }
  const shared = groupExpenses.find(
    (e) => toPaise(e.amount) === toPaise(bill.amount) && daysApart(e.date, bill.date) <= 1,
  );
  if (shared) {
    checks.push({
      kind: "GROUP_DUPLICATE",
      text: `You paid the same amount for “${shared.description}” in ${shared.groupName}. Your share of it is already counted.`,
      spendIds: [],
    });
  }
  return [...checks, ...unusualItems(bill, priceHistory(others))];
}

/** Looks back over a month of saved bills. */
export function checkSaved(month: Spend[], history: Spend[]): Check[] {
  const checks: Check[] = [];
  month.forEach((a, i) => {
    for (const b of month.slice(i + 1)) {
      if (looksSame(a, b)) {
        checks.push({
          kind: "DUPLICATE",
          text: `${label(a)} for ${formatRupees(toPaise(a.amount))} is saved twice, on ${formatDay(a.date)} and ${formatDay(b.date)}.`,
          spendIds: [a.id, b.id],
        });
      }
    }
  });
  const prices = priceHistory(history);
  return [...checks, ...month.flatMap((bill) => unusualItems(bill, prices))];
}
