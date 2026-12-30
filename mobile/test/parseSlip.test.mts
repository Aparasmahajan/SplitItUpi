import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { findDate, parseSlip, type OcrLine } from "../src/slip/parseSlip.ts";

/** Lines as an OCR engine returned them for five sample slips, misreads included. */
const slips = JSON.parse(readFileSync(new URL("./slips.json", import.meta.url), "utf8")) as Record<
  string,
  [string, number, number, number, number][]
>;
const read = (name: string) =>
  parseSlip(slips[name]!.map(([text, x, y, width, height]) => ({ text, x, y, width, height })));
/** One OCR line per string, top to bottom. */
const typed = (...rows: string[]) =>
  parseSlip(rows.map((text, i): OcrLine => ({ text, x: 0, y: i * 40, width: text.length * 12, height: 24 })));
const pairs = (d: { items: { name: string; amount: number }[] }) => d.items.map((i) => [i.name, i.amount]);

test("supermarket: quantity and rate columns dropped, included GST not added again", () => {
  const slip = read("supermarket");
  assert.equal(slip.merchant, "Fresh Basket Supermarket");
  assert.equal(slip.date, "2026-12-14");
  assert.equal(slip.total, 746.5);
  assert.equal(slip.method, "UPI");
  assert.deepEqual(slip.items.map((i) => i.amount), [66, 262, 168.5, 210, 40]);
  assert.equal(slip.items[1]!.name, "Aashirvaad atta 5kg");
});

test("restaurant: GST and service charge added, rupee sign read as a digit", () => {
  const slip = read("restaurant");
  assert.equal(slip.total, 968);
  assert.deepEqual(pairs(slip), [
    ["Paneer Tikka", 280], ["Butter Naan", 200], ["Dal Makhani", 240], ["Sweet Lassi", 160], ["Taxes and charges", 88],
  ]);
});

test("fuel slip: labelled lines", () => {
  const slip = read("petrol");
  assert.deepEqual([slip.merchant, slip.date, slip.total], ["Indian Oil", "2026-12-09", 1200]);
  assert.deepEqual(pairs(slip), [["Petrol", 1200]]);
});

test("UPI payment screenshot", () => {
  assert.deepEqual(read("upi"), {
    merchant: "Ganesh Medical Store", date: "2026-12-14", total: 450, method: "UPI",
    items: [{ name: "Ganesh Medical Store", amount: 450 }],
  });
});

test("pharmacy photographed at an angle: discount and round off", () => {
  const slip = read("pharmacy");
  assert.equal(slip.total, 216);
  assert.deepEqual(slip.items.map((i) => i.amount), [32.4, 118, 90, -0.36, -24.04]);
  assert.equal(slip.items[2]!.name, "Vitamin C");
});

test("name on one line, quantity and price on the next", () => {
  const slip = typed("Corner Shop", "Item  Qty  Price", "Basmati Rice", "2 x 90.00  180.00", "Sugar  45.00", "Total  225.00");
  assert.deepEqual(pairs(slip), [["Basmati Rice", 180], ["Sugar", 45]]);
});

test("a total that doesn't match is kept, so the app can point it out", () => {
  const slip = typed("Corner Shop", "Sugar  45.00", "Total  145.00");
  assert.equal(slip.total, 145);
  assert.deepEqual(pairs(slip), [["Sugar", 45]]);
});

test("Indian number grouping and a space inside the price", () => {
  const slip = typed("Croma", "Laptop  1,24,999.00", "Bag  1 200. 00", "Grand Total  Rs. 1,25,199.00");
  assert.equal(slip.total, 125199);
  assert.deepEqual(pairs(slip), [["Laptop", 124999], ["Bag", 200]]);
});

test("nothing useful gives an empty draft", () => {
  assert.deepEqual(parseSlip([]), { merchant: "", date: null, items: [], total: null, method: null });
});

test("dates are read day first, and impossible ones ignored", () => {
  assert.equal(findDate("Dt 03/04/2026"), "2026-04-03");
  assert.equal(findDate("3rd Jan 26"), "2026-01-03");
  assert.equal(findDate("Dec 14, 2026"), "2026-12-14");
  assert.equal(findDate("31/02/2026"), null);
  assert.equal(findDate("Ph 98765-43210"), null);
});
