import { describe, expect, it } from "vitest";
import { settleUp } from "@/domain/balances";
import { allocate, sum } from "@/domain/money";
import { splitExpense } from "@/domain/split";
import { upiLink } from "@/domain/upi";

const people = (...values: (number | undefined)[]) =>
  values.map((value, i) => ({ memberId: "abcdef"[i]!, value }));
const parts = (m: Map<string, number>) => [...m.values()];

describe("splitting", () => {
  it("never loses a paisa", () => {
    expect(parts(splitExpense(10000, "EQUAL", people(undefined, undefined, undefined)))).toEqual([3334, 3333, 3333]);
    for (let total = 1; total < 400; total++) {
      expect(sum(allocate(total, [1, 2, 3.5, 0.1]))).toBe(total);
    }
  });
  it("splits by exact amount, percent and shares", () => {
    expect(parts(splitExpense(10000, "EXACT", people(70.5, 29.5)))).toEqual([7050, 2950]);
    expect(parts(splitExpense(9999, "PERCENT", people(50, 50)))).toEqual([5000, 4999]);
    expect(parts(splitExpense(9000, "SHARES", people(2, 1)))).toEqual([6000, 3000]);
  });
  it("rejects splits that don't add up", () => {
    expect(() => splitExpense(10000, "EXACT", people(70, 29))).toThrow("add up");
    expect(() => splitExpense(10000, "PERCENT", people(70, 29))).toThrow("100");
    expect(() => splitExpense(10000, "SHARES", people(0, 0))).toThrow("share");
    expect(() => splitExpense(10000, "SHARES", people(3, -1))).toThrow("negative");
    expect(() => splitExpense(100, "EQUAL", [{ memberId: "a" }, { memberId: "a" }])).toThrow("twice");
  });
});

describe("settling up", () => {
  const settle = (...net: number[]) => settleUp(new Map(net.map((n, i) => [String(i), n])));

  it("clears every balance", () => {
    const net = [500, -200, -300, 1200, -700, -500];
    const left = [...net];
    for (const t of settle(...net)) {
      left[Number(t.from)]! += t.amount;
      left[Number(t.to)]! -= t.amount;
    }
    expect(left.every((n) => n === 0)).toBe(true);
  });
  it("finds the fewest payments where largest-first would need more", () => {
    // {4,5,-9} and {7,3,-10} settle on their own, as do {5,-5} and {6,-4,-2}.
    expect(settle(4, 5, -9, 7, 3, -10)).toHaveLength(4);
    expect(settle(6, 5, -5, -4, -2)).toHaveLength(3);
    expect(settle(0, 0)).toEqual([]);
  });
});

it("writes UPI links that payment apps accept", () => {
  expect(upiLink({ upiId: "asha@okaxis", name: "Asha Rao", amount: 123450, note: "Flat & food" })).toBe(
    "upi://pay?pa=asha@okaxis&pn=Asha%20Rao&am=1234.50&cu=INR&tn=Flat%20%26%20food",
  );
});
