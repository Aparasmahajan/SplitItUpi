/** All arithmetic is done in whole paise. Rupees appear only in JSON and in the sheet. */
export const toPaise = (rupees: number) => Math.round(rupees * 100);
export const toRupees = (paise: number) => paise / 100;

export const sum = (values: Iterable<number>) => {
  let total = 0;
  for (const v of values) total += v;
  return total;
};

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export const formatRupees = (paise: number) => `₹${inr.format(paise / 100)}`;

/**
 * Divide `total` paise in proportion to `weights`. The parts always add up to
 * `total`: leftover paise go to the largest remainders, earliest first.
 */
export function allocate(total: number, weights: number[]): number[] {
  const weightSum = sum(weights);
  if (weightSum <= 0) throw new Error("weights must add up to more than zero");
  const exact = weights.map((w) => (total * w) / weightSum);
  const parts = exact.map(Math.floor);
  let left = total - sum(parts);
  const order = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    parts[index]! += 1;
    left -= 1;
  }
  return parts;
}
