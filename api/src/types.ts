export const SPLIT_TYPES = ["EQUAL", "EXACT", "PERCENT", "SHARES"] as const;
export type SplitType = (typeof SPLIT_TYPES)[number];

export const PAYMENT_METHODS = ["UPI", "CARD", "CASH", "OTHER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const SETTLEMENT_METHODS = ["UPI", "CASH", "OTHER"] as const;
export type SettlementMethod = (typeof SETTLEMENT_METHODS)[number];

export const CATEGORIES = [
  "Groceries",
  "Eating out",
  "Transport",
  "Shopping",
  "Bills",
  "Rent",
  "Health",
  "Entertainment",
  "Education",
  "Travel",
  "Personal care",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** A row of the Users tab. Never send this to the app as it is: see `profileOf` and `publicProfile`. */
export type User = {
  id: string;
  username: string;
  name: string;
  upiId: string;
  phone: string;
  email: string;
  passwordHash: string;
  /** Sessions started before this moment are no longer valid. */
  passwordChangedAt: string;
  createdAt: string;
};

export type Group = { id: string; name: string; description: string; createdBy: string; createdAt: string };

export type Membership = { id: string; groupId: string; memberId: string; createdAt: string };

export type Expense = {
  id: string;
  groupId: string;
  description: string;
  amount: number;
  category: Category;
  paidBy: string;
  splitType: SplitType;
  participants: { memberId: string; value?: number }[];
  date: string;
  createdAt: string;
  updatedAt: string;
};

export type Settlement = {
  id: string;
  groupId: string;
  fromMember: string;
  toMember: string;
  amount: number;
  method: SettlementMethod;
  reference: string;
  date: string;
  createdAt: string;
};

export type SpendItem = { name: string; amount: number; category: Category };

/** One personal bill. `amount` is always the sum of its items. */
export type Spend = {
  id: string;
  memberId: string;
  merchant: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  note: string;
  items: SpendItem[];
  source: "MANUAL" | "SLIP";
  createdAt: string;
  updatedAt: string;
};

export type Budget = {
  id: string;
  memberId: string;
  category: Category;
  limit: number;
  updatedAt: string;
};

export type Tables = {
  users: User;
  groups: Group;
  groupMembers: Membership;
  expenses: Expense;
  settlements: Settlement;
  spends: Spend;
  budgets: Budget;
};
export type TableName = keyof Tables;
