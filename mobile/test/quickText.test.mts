import assert from "node:assert/strict";
import { test } from "node:test";
import { parseQuickText } from "../src/lib/quickText.ts";

const read = (text: string) => parseQuickText(text).items.map((i) => [i.name, i.amount]);

test("amount before or after the name", () => {
  assert.deepEqual(read("250 chai and samosa, petrol 1200"), [["Chai and samosa", 250], ["Petrol", 1200]]);
  assert.deepEqual(read("₹40 for tea\nrs. 99.50 bread"), [["Tea", 40], ["Bread", 99.5]]);
});
test("quantities, thousands and k", () => {
  assert.deepEqual(read("2 samosa 40, rent 9,500, 1.5k shoes"), [["2 samosa", 40], ["Rent", 9500], ["Shoes", 1500]]);
  assert.deepEqual(read("atta 5kg 245"), [["Atta 5kg", 245]]);
  assert.deepEqual(read("chai 40,petrol 1,200"), [["Chai", 40], ["Petrol", 1200]]);
});
test("says what it could not read", () => {
  assert.deepEqual(parseQuickText("milk, 50, eggs 60"), { items: [{ name: "Eggs", amount: 60 }], skipped: ["milk", "50"] });
});
