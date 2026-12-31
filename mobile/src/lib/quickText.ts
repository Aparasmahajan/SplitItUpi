const AMOUNT = String.raw`(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d{1,2})?)(k)?(?:\s*(?:\/-|rs|rupees))?`;
const FIRST = new RegExp(`^${AMOUNT}(?=\\s|$)\\s*(?:for|on)?\\s*(.*)$`, "i");
const LAST = new RegExp(`^(.*?)\\s+(?:for|=|-|:)?\\s*${AMOUNT}$`, "i");

const amountOf = (digits: string, k?: string) => Number(digits.replace(/,/g, "")) * (k ? 1000 : 1);

/** Reads "chai 40, 1200 petrol" into items. Parts without a name and an amount are returned as `skipped`. */
export function parseQuickText(text: string): { items: { name: string; amount: number }[]; skipped: string[] } {
  const items: { name: string; amount: number }[] = [];
  const skipped: string[] = [];
  // A comma between digits is a thousands separator, not a new item.
  for (const raw of text.split(/[;\n+]|,(?!\d{2,3}(?!\d))/)) {
    const part = raw.trim();
    if (!part) continue;
    // "2 samosa 40" starts and ends with a number. The last one is the price.
    const last = LAST.exec(part);
    const first = last ? null : FIRST.exec(part);
    const name = (last ? last[1]! : (first?.[3] ?? "")).trim();
    const amount = last ? amountOf(last[2]!, last[3]) : first ? amountOf(first[1]!, first[2]) : 0;
    if (amount > 0 && /\p{L}/u.test(name)) {
      items.push({ name: name.charAt(0).toUpperCase() + name.slice(1), amount });
    } else {
      skipped.push(part);
    }
  }
  return { items, skipped };
}
