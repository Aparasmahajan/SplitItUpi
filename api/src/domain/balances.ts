import type { Expense, Settlement } from "../types";
import { toPaise } from "./money";
import { splitExpense } from "./split";

export type Transfer = { from: string; to: string; amount: number };

/** Net paise per member: positive means the group owes them, negative means they owe. */
export function netBalances(
  memberIds: string[],
  expenses: Expense[],
  settlements: Settlement[],
): Map<string, number> {
  const net = new Map(memberIds.map((id) => [id, 0]));
  const add = (id: string, paise: number) => net.set(id, (net.get(id) ?? 0) + paise);

  for (const e of expenses) {
    const total = toPaise(e.amount);
    add(e.paidBy, total);
    for (const [id, share] of splitExpense(total, e.splitType, e.participants)) add(id, -share);
  }
  for (const s of settlements) {
    add(s.fromMember, toPaise(s.amount));
    add(s.toMember, -toPaise(s.amount));
  }
  return net;
}

const EXACT_LIMIT = 14;

/**
 * The settle-up plan with the fewest payments.
 *
 * A set of k people whose balances add up to zero can settle in k-1 payments,
 * so the fewest payments come from cutting the group into as many zero-sum sets
 * as possible. That search is exponential, so above EXACT_LIMIT people with a
 * balance the whole group is settled as one set, which can cost extra payments.
 */
export function settleUp(net: Map<string, number>): Transfer[] {
  const open = [...net].filter(([, amount]) => amount !== 0);
  const sets = open.length <= EXACT_LIMIT ? zeroSumSets(open) : [open];
  return sets.flatMap(settleSet);
}

function zeroSumSets(people: [string, number][]): [string, number][][] {
  const n = people.length;
  if (n === 0) return [];
  const full = (1 << n) - 1;
  const total = new Array<number>(full + 1).fill(0);
  const best = new Array<number>(full + 1).fill(0);
  const last = new Array<number>(full + 1).fill(-1);

  // best[mask]: most zero-sum prefixes met while adding the people in mask one by one.
  for (let mask = 1; mask <= full; mask++) {
    let top = -1;
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      const rest = mask ^ (1 << i);
      total[mask] = total[rest]! + people[i]![1];
      if (best[rest]! > top) {
        top = best[rest]!;
        last[mask] = i;
      }
    }
    best[mask] = top + (total[mask] === 0 ? 1 : 0);
  }

  const sets: [string, number][][] = [];
  let current: [string, number][] = [];
  for (let mask = full; mask; mask ^= 1 << last[mask]!) {
    if (total[mask] === 0 && current.length) {
      sets.push(current);
      current = [];
    }
    current.push(people[last[mask]!]!);
  }
  if (current.length) sets.push(current);
  return sets;
}

function settleSet(people: [string, number][]): Transfer[] {
  const debtors = people.filter(([, a]) => a < 0).map(([id, a]) => ({ id, left: -a }));
  const creditors = people.filter(([, a]) => a > 0).map(([id, a]) => ({ id, left: a }));
  const transfers: Transfer[] = [];
  for (;;) {
    debtors.sort((a, b) => b.left - a.left);
    creditors.sort((a, b) => b.left - a.left);
    const from = debtors[0];
    const to = creditors[0];
    if (!from?.left || !to?.left) return transfers;
    const amount = Math.min(from.left, to.left);
    transfers.push({ from: from.id, to: to.id, amount });
    from.left -= amount;
    to.left -= amount;
  }
}
