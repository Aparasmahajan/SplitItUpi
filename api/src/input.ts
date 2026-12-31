import { z } from "zod";
import { isRealDate, MONTH, today } from "./domain/dates";
import { UPI_ID } from "./domain/upi";
import { badRequest } from "./errors";
import { CATEGORIES, PAYMENT_METHODS, SETTLEMENT_METHODS, SPLIT_TYPES } from "./types";

const text = (what: string, max: number) =>
  z.string(`${what} is required`).trim().min(1, `${what} is required`).max(max, `${what} is too long`);
const optionalText = (what: string, max: number) =>
  z.string().trim().max(max, `${what} is too long`).default("");

const MAX_RUPEES = 10_000_000;
const rupees = z
  .number("Enter an amount")
  .min(-MAX_RUPEES, "That amount is too large")
  .max(MAX_RUPEES, "That amount is too large")
  .transform((n) => Math.round(n * 100) / 100);
const positiveRupees = rupees.refine((n) => n > 0, "The amount must be more than zero");
const date = z
  .string()
  .refine(isRealDate, "Use a real date, like 2026-01-31")
  .default(() => today());
const category = z.enum(CATEGORIES, "Unknown category");

const upiId = z
  .string()
  .trim()
  .refine((v) => v === "" || UPI_ID.test(v), "That UPI ID doesn't look right. Example: name@okaxis");
const email = z
  .string()
  .trim()
  .refine((v) => v === "" || z.email().safeParse(v).success, "That email doesn't look right");
const phone = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\+?[\d\s-]{7,16}$/.test(v), "That phone number doesn't look right");

const username = z
  .string("Choose a username")
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9._]{1,18})[a-z0-9]$/, "Use 3 to 20 letters, numbers, dots or underscores for the username");
const password = z
  .string("Choose a password")
  .min(8, "Use at least 8 characters for the password")
  .max(200, "That password is too long");

export const signupInput = z.object({ username, password, name: text("Name", 60), upiId: upiId.default("") });
export const loginInput = z.object({
  username: z.string("Enter your username").trim().toLowerCase().min(1, "Enter your username").max(60),
  password: z.string("Enter your password").min(1, "Enter your password").max(200),
});
export const profilePatch = z.object({
  name: text("Name", 60).optional(),
  upiId: upiId.optional(),
  phone: phone.optional(),
  email: email.optional(),
});
export const passwordInput = z.object({ currentPassword: z.string().max(200), newPassword: password });
export const closeAccountInput = z.object({ password: z.string("Enter your password").max(200) });

export const settleInput = z.object({
  /** What the person saw on screen, so a balance that changed meanwhile is not settled by mistake. */
  amount: rupees.refine((n) => n >= 0, "The amount can't be negative"),
  method: z.enum(SETTLEMENT_METHODS, "Unknown payment method").default("UPI"),
  reference: optionalText("Reference", 60),
});

const memberIds = z.array(z.string().min(1)).max(100);
export const groupInput = z.object({
  name: text("Group name", 60),
  description: optionalText("Description", 200),
  memberIds: memberIds.default([]),
});
export const groupPatch = z.object({
  name: text("Group name", 60).optional(),
  description: z.string().trim().max(200, "Description is too long").optional(),
});
export const addMembersInput = z.object({ memberIds: memberIds.min(1, "Choose at least one person") });

export const expenseInput = z.object({
  description: text("Description", 120),
  amount: positiveRupees,
  paidBy: text("Who paid", 60),
  splitType: z.enum(SPLIT_TYPES, "Unknown split type").default("EQUAL"),
  participants: z
    .array(z.object({ memberId: z.string().min(1), value: z.number().optional() }))
    .min(1, "Choose at least one person to split with")
    .max(100),
  category: category.optional(),
  date,
});

export const settlementInput = z.object({
  fromMember: text("Who paid", 60),
  toMember: text("Who received", 60),
  amount: positiveRupees,
  method: z.enum(SETTLEMENT_METHODS, "Unknown payment method").default("UPI"),
  reference: optionalText("Reference", 60),
  date,
});

export const spendInput = z.object({
  merchant: optionalText("Shop", 80),
  date,
  method: z.enum(PAYMENT_METHODS, "Unknown payment method").default("UPI"),
  note: optionalText("Note", 300),
  source: z.enum(["MANUAL", "SLIP"]).default("MANUAL"),
  items: z
    .array(
      z.object({
        name: text("Item name", 80),
        // Negative amounts are discounts.
        amount: rupees.refine((n) => n !== 0, "Every item needs an amount"),
        category: category.optional(),
      }),
    )
    .min(1, "Add at least one item")
    .max(150, "A bill can have at most 150 items"),
});

export const checkInput = spendInput.extend({
  /** Set when editing, so a bill is not reported as a duplicate of itself. */
  id: z.string().optional(),
});

export const budgetsInput = z.object({
  budgets: z.array(z.object({ category, limit: rupees.refine((n) => n >= 0, "A budget can't be negative") })),
});

export function parse<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  const result = schema.safeParse(body);
  if (!result.success) throw badRequest(result.error.issues[0]?.message ?? "Invalid request");
  return result.data;
}

export function parseMonth(value: string | null): string {
  if (!value) return today().slice(0, 7);
  if (!MONTH.test(value)) throw badRequest("Use a month like 2026-01");
  return value;
}
