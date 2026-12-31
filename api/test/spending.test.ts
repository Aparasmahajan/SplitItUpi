import { describe, expect, it } from "vitest";
import { buildCategoriser, itemKey, suggestForBill } from "@/domain/categorise";
import { checkBill, checkSaved } from "@/domain/checks";
import { buildDashboard, type Entry } from "@/domain/dashboard";
import type { Category, Spend } from "@/types";

let n = 0;
const bill = (date: string, merchant: string, ...lines: [string, number, Category?][]): Spend => ({
  id: `s${++n}`, memberId: "me", merchant, date, method: "UPI", note: "", source: "MANUAL",
  amount: lines.reduce((t, l) => t + l[1], 0),
  items: lines.map(([name, amount, category = "Other"]) => ({ name, amount, category })),
  createdAt: date, updatedAt: date,
});

describe("categories", () => {
  const suggest = buildCategoriser([]);
  it.each([
    ["AMUL MILK 500ML", "Groceries"],
    ["2 Samosas", "Eating out"],
    ["Petrol", "Transport"],
    ["Gas bill", "Bills"],
    ["Dolo 650 tablet", "Health"],
    ["Notebook", "Education"],
    ["House rent", "Rent"],
    ["Price adjustment", "Other"], // "rice" must not match inside "price"
  ])("%s is %s", (name, category) => expect(suggest(name).category).toBe(category));

  it("uses the shop when the item says nothing", () => {
    expect(suggest("Item 4471", "Apollo Pharmacy")).toEqual({ category: "Health", from: "keyword" });
  });
  it("puts tax with the biggest item, not in Other", () => {
    const items = [{ name: "Taxes and charges", amount: 88 }, { name: "Shampoo", amount: 50 }, { name: "Butter Naan", amount: 200 }];
    expect(suggestForBill([], items, "").map((s) => s.category)).toEqual(["Eating out", "Personal care", "Eating out"]);
  });
  it("prefers what this person chose last time", () => {
    const learned = buildCategoriser([
      bill("2026-01-01", "", ["Chai", 10, "Eating out"]),
      bill("2026-02-01", "", ["Chai", 10, "Groceries"]),
    ]);
    expect(learned("2 chai")).toEqual({ category: "Groceries", from: "history" });
  });
  it("groups the same item written differently", () => {
    expect(new Set(["Samosa", "2 samosas", "SAMOSA 2pcs", "samosa x 2"].map(itemKey)).size).toBe(1);
    expect(itemKey("7 11")).toBe("7 11");
  });
});

describe("checks", () => {
  const kinds = (b: Spend, history: Spend[], paid = [] as Parameters<typeof checkBill>[2]) =>
    checkBill(b, history, paid, "2026-06-30").map((c) => c.kind);

  it("spots the same bill saved again, but not itself", () => {
    const first = bill("2026-06-10", "DMart", ["Milk", 60]);
    expect(kinds(bill("2026-06-11", "D-MART".replace("-", ""), ["Milk", 60]), [first])).toEqual(["DUPLICATE"]);
    expect(kinds(first, [first])).toEqual([]);
    expect(kinds(bill("2026-06-14", "DMart", ["Milk", 60]), [first])).toEqual([]);
    expect(kinds(bill("2026-06-10", "Blinkit", ["Milk", 60]), [first])).toEqual([]);
  });
  it("spots an unusual price only once there is enough history", () => {
    const past = [100, 110, 90].map((a, i) => bill(`2026-0${i + 1}-05`, "", ["Milk", a]));
    expect(kinds(bill("2026-06-05", "", ["Milk", 900]), past)).toEqual(["UNUSUAL"]);
    expect(kinds(bill("2026-06-05", "", ["Milk", 150]), past)).toEqual([]);
    expect(kinds(bill("2026-06-05", "", ["Milk", 900]), past.slice(1))).toEqual([]);
  });
  it("spots future dates and bills already in a group", () => {
    const paid = [{ groupName: "Flat", description: "Dinner", amount: 900, date: "2026-07-02" }];
    expect(kinds(bill("2026-07-02", "", ["Food", 900]), [], paid)).toEqual(["FUTURE_DATE", "GROUP_DUPLICATE"]);
  });
  it("reports a saved pair once", () => {
    const pair = [bill("2026-06-10", "DMart", ["Milk", 60]), bill("2026-06-10", "DMart", ["Milk", 60])];
    expect(checkSaved(pair, pair).map((c) => c.spendIds)).toEqual([pair.map((p) => p.id)]);
  });
});

describe("dashboard", () => {
  const entry = (date: string, name: string, rupees: number, category: Category, source: Entry["source"] = "personal") => ({
    date, name, paise: rupees * 100, category, source,
  });
  const entries = [
    entry("2026-05-03", "Rent", 9000, "Rent"),
    entry("2026-05-08", "Petrol", 1000, "Transport"),
    entry("2026-05-28", "Petrol", 5000, "Transport"),
    entry("2026-06-01", "Rent", 9000, "Rent"),
    entry("2026-06-05", "Petrol", 2000, "Transport"),
    entry("2026-06-07", "2 Samosas", 40, "Eating out"),
    entry("2026-06-09", "Samosa", 20, "Eating out"),
    entry("2026-06-09", "Discount", -10, "Eating out"),
    entry("2026-06-09", "Dinner", 950, "Eating out", "group"),
  ];
  const budgets = [{ id: "b", memberId: "me", category: "Transport" as const, limit: 1500, updatedAt: "" }];
  const d = buildDashboard(entries, budgets, "2026-06", "2026-06-10");

  it("adds up", () => {
    expect(d.total).toBe(12000);
    expect(d.categories.reduce((t, c) => t + c.amount, 0)).toBe(d.total);
    expect(d.groupShare).toBe(950);
    expect(d.trend.map((t) => t.total)).toEqual([0, 0, 0, 0, 15000, 12000]);
  });
  it("compares a part month with the same days of the month before", () => {
    expect(d.previousTotal).toBe(10000);
    expect(buildDashboard(entries, [], "2026-05", "2026-06-10").previousIsPartial).toBe(false);
  });
  it("groups items and leaves discounts out of the item list", () => {
    expect(d.items.map((i) => [i.amount, i.times])).toEqual([[9000, 1], [2000, 1], [950, 1], [60, 2]]);
  });
  it("explains budgets, changes and pace without stretching rent", () => {
    expect(d.insights).toEqual([
      "Transport is ₹500 over its ₹1,500 budget.",
      "Transport is up ₹1,000: ₹2,000, against ₹1,000 by this day in May.",
      "At this pace June ends at about ₹18,000.",
    ]);
  });
  it("is empty, not broken, with no data", () => {
    expect(buildDashboard([], [], "2026-06", "2026-06-10")).toMatchObject({ total: 0, categories: [], insights: [] });
  });
});
