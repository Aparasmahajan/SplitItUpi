import { addDays, addMonths, today } from "./domain/dates";
import { hashPassword } from "./auth";
import type { Store } from "./store/store";
import type { Category, Expense, PaymentMethod, Spend } from "./types";

type Line = [name: string, amount: number, category: Category];

export const DEMO_PASSWORD = "demo1234";

/** Sample data for the in-memory demo, ending today so the dashboard has a current month. */
export async function seed(store: Store): Promise<void> {
  const now = new Date().toISOString();
  const end = today();
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const person = (username: string, name: string) => ({
    id: crypto.randomUUID(), username, name, upiId: `${username}@example`, phone: "", email: "",
    passwordHash, passwordChangedAt: now, createdAt: now,
  });
  const asha = person("asha", "Asha Rao");
  const kabir = person("kabir", "Kabir Shah");
  const meera = person("meera", "Meera Nair");
  const dev = person("dev", "Dev Patel"); // in no group, to try out search
  await store.insert("users", [asha, kabir, meera, dev]);

  const flat = { id: crypto.randomUUID(), name: "Flat 302", description: "Shared bills", createdBy: asha.id, createdAt: now };
  await store.insert("groups", [flat]);
  const everyone = [asha, kabir, meera];
  await store.insert(
    "groupMembers",
    everyone.map((m) => ({ id: crypto.randomUUID(), groupId: flat.id, memberId: m.id, createdAt: now })),
  );

  const expense = (
    daysAgo: number, description: string, amount: number, category: Category, paidBy: { id: string },
  ): Expense => ({
    id: crypto.randomUUID(), groupId: flat.id, description, amount, category, paidBy: paidBy.id,
    splitType: "EQUAL", participants: everyone.map((m) => ({ memberId: m.id })),
    date: addDays(end, -daysAgo), createdAt: now, updatedAt: now,
  });
  await store.insert("expenses", [
    expense(4, "Electricity bill", 1860, "Bills", asha),
    expense(9, "Broadband", 999, "Bills", kabir),
    expense(13, "Friday dinner", 1740, "Eating out", meera),
  ]);

  const spends: Spend[] = [];
  const bill = (date: string, merchant: string, method: PaymentMethod, ...lines: Line[]) => {
    if (date > end) return;
    spends.push({
      id: crypto.randomUUID(), memberId: asha.id, merchant, date, method, note: "", source: "MANUAL",
      amount: lines.reduce((t, l) => t + l[1], 0),
      items: lines.map(([name, amount, category]) => ({ name, amount, category })),
      createdAt: now, updatedAt: now,
    });
  };
  for (let back = 5; back >= 0; back--) {
    const month = addMonths(end.slice(0, 7), -back);
    const on = (day: number) => `${month}-${String(day).padStart(2, "0")}`;
    const drift = [0.9, 1.05, 0.95, 1.1, 1, 1.15][5 - back]!;
    const vary = (n: number) => Math.round(n * drift);
    bill(on(1), "", "UPI", ["Rent", 9500, "Rent"]);
    bill(on(2), "DMart", "UPI",
      ["Atta 5kg", 245, "Groceries"], ["Toor dal", vary(168), "Groceries"],
      ["Milk", 132, "Groceries"], ["Shampoo", 210, "Personal care"]);
    bill(on(4), "Indian Oil", "CARD", ["Petrol", vary(1200), "Transport"]);
    bill(on(6), "", "CASH", ["Chai", 40, "Eating out"], ["Samosa", 30, "Eating out"]);
    bill(on(9), "Apollo Pharmacy", "UPI", ["Medicines", vary(320), "Health"]);
    bill(on(12), "", "UPI", ["Auto", vary(180), "Transport"]);
    bill(on(15), "Zomato", "UPI", ["Biryani", vary(420), "Eating out"]);
    bill(on(18), "Indian Oil", "CARD", ["Petrol", vary(1100), "Transport"]);
    bill(on(21), "DMart", "UPI",
      ["Vegetables", vary(310), "Groceries"], ["Milk", 132, "Groceries"], ["Rice 5kg", 390, "Groceries"]);
    bill(on(25), "PVR", "UPI", ["Movie ticket", vary(560), "Entertainment"], ["Popcorn", 280, "Entertainment"]);
  }
  await store.insert("spends", spends);

  const budget = (category: Category, limit: number) => ({
    id: crypto.randomUUID(), memberId: asha.id, category, limit, updatedAt: now,
  });
  await store.insert("budgets", [budget("Groceries", 2500), budget("Eating out", 1000), budget("Transport", 3000)]);
}
