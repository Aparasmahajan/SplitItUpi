import { badRequest } from "../errors";
import type { SplitType } from "../types";
import { allocate, sum, toPaise } from "./money";

export type Participant = { memberId: string; value?: number };

/** How many paise each participant owes for an expense of `total` paise. */
export function splitExpense(
  total: number,
  type: SplitType,
  participants: Participant[],
): Map<string, number> {
  if (participants.length === 0) throw badRequest("Choose at least one person to split with");
  const ids = participants.map((p) => p.memberId);
  if (new Set(ids).size !== ids.length) throw badRequest("A person is listed twice in this split");

  const values = participants.map((p) => p.value ?? 0);
  if (type !== "EQUAL" && values.some((v) => v < 0)) {
    throw badRequest("Split values can't be negative");
  }

  let parts: number[];
  switch (type) {
    case "EQUAL":
      parts = allocate(total, participants.map(() => 1));
      break;
    case "EXACT": {
      parts = values.map(toPaise);
      if (sum(parts) !== total) throw badRequest("The amounts must add up to the total");
      break;
    }
    case "PERCENT":
      if (Math.abs(sum(values) - 100) > 0.01) throw badRequest("Percentages must add up to 100");
      parts = allocate(total, values);
      break;
    case "SHARES":
      if (sum(values) <= 0) throw badRequest("Give at least one person a share");
      parts = allocate(total, values);
      break;
  }
  return new Map(ids.map((id, i) => [id, parts[i]!]));
}
