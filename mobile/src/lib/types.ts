export const CATEGORIES = [
  "Groceries", "Eating out", "Transport", "Shopping", "Bills", "Rent", "Health",
  "Entertainment", "Education", "Travel", "Personal care", "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];
export type PaymentMethod = "UPI" | "CARD" | "CASH" | "OTHER";
export type SplitType = "EQUAL" | "EXACT" | "PERCENT" | "SHARES";

export type Profile = { id: string; username: string; name: string; upiId: string; phone: string; email: string };
export type Person = { id: string; username: string; name: string };
export type Member = Person & { upiId: string };

/** `net` is positive when they owe you. */
export type Balance = Person & {
  net: number; upiLink: string | null; upiId: string; groups: { groupId: string; name: string; net: number }[];
};
export type Balances = { owe: number; owed: number; people: Balance[] };

export type GroupListItem = { id: string; name: string; description: string; memberIds: string[]; total: number; myNet: number };

export type SettleUp = {
  from: string; fromName: string; to: string; toName: string; amount: number; upiLink: string | null;
};

export type GroupExpense = {
  id: string; groupId: string; description: string; amount: number; category: Category; paidBy: string;
  splitType: SplitType; participants: { memberId: string; value?: number }[];
  shares: { memberId: string; amount: number }[]; date: string;
};

export type Settlement = {
  id: string; fromMember: string; toMember: string; amount: number; method: string; reference: string; date: string;
};

export type GroupBundle = {
  id: string; name: string; description: string; createdBy: string; total: number; members: Member[];
  balances: { memberId: string; net: number }[];
  settleUps: SettleUp[]; expenses: GroupExpense[]; settlements: Settlement[];
};

export type SpendItem = { name: string; amount: number; category?: Category };
export type SpendInput = {
  merchant: string; date: string; method: PaymentMethod; note: string; source: "MANUAL" | "SLIP"; items: SpendItem[];
};
export type Spend = Omit<SpendInput, "items"> & {
  id: string; amount: number; items: Required<SpendItem>[];
};

export type GroupShare = {
  expenseId: string; groupId: string; groupName: string; description: string; category: Category; date: string; amount: number;
};

export type Check = { kind: string; text: string; spendIds: string[] };
export type CheckResult = {
  suggestions: { category: Category; from: "history" | "keyword" | "none" }[];
  checks: Check[];
};

export type Dashboard = {
  month: string; total: number; groupShare: number; previousTotal: number; previousIsPartial: boolean; billCount: number;
  categories: { category: Category; amount: number; previousAmount: number; limit: number | null }[];
  items: { name: string; category: Category; amount: number; times: number }[];
  trend: { month: string; total: number }[];
  insights: string[];
  checks: Check[];
};
