/**
 * Turns the text found on a slip into a draft bill. Everything here is plain
 * string and position work, so it runs on the phone and in tests alike.
 */

export type OcrLine = { text: string; x: number; y: number; width: number; height: number };

export type SlipDraft = {
  merchant: string;
  /** YYYY-MM-DD, or null when no date could be read. */
  date: string | null;
  items: { name: string; amount: number }[];
  /** The total printed on the slip, or null when none was found. */
  total: number | null;
  method: "UPI" | "CARD" | "CASH" | null;
};

/* Rows */

/**
 * OCR returns the item column and the price column as separate lines. Lines at
 * the same height belong to one printed row, so join them left to right.
 */
export function toRows(lines: OcrLine[]): string[] {
  const middle = (l: OcrLine) => l.y + l.height / 2;
  const tilt = estimateTilt(lines);
  const level = (l: OcrLine) => middle(l) - tilt * (l.x + l.width / 2);

  const rows: { level: number; height: number; lines: OcrLine[] }[] = [];
  for (const line of [...lines].sort((a, b) => level(a) - level(b))) {
    if (!line.text.trim()) continue;
    const row = rows.at(-1);
    if (row && Math.abs(level(line) - row.level) < Math.min(row.height, line.height) * 0.55) {
      row.lines.push(line);
      row.level = row.lines.reduce((t, l) => t + level(l), 0) / row.lines.length;
    } else {
      rows.push({ level: level(line), height: line.height, lines: [line] });
    }
  }
  return rows.map((r) =>
    r.lines
      .sort((a, b) => a.x - b.x)
      .map((l) => l.text.trim())
      .join("  "),
  );
}

/** Slope of a photo taken at a slight angle, from pairs of a left and a right line. */
function estimateTilt(lines: OcrLine[]): number {
  const slopes: number[] = [];
  for (const a of lines) {
    let best: { slope: number; dy: number } | null = null;
    for (const b of lines) {
      const dx = b.x + b.width / 2 - (a.x + a.width / 2);
      if (dx < a.width * 0.6 || dx < a.height * 5) continue;
      const dy = b.y + b.height / 2 - (a.y + a.height / 2);
      const slope = dy / dx;
      if (Math.abs(slope) < 0.12 && (!best || Math.abs(dy) < Math.abs(best.dy))) best = { slope, dy };
    }
    if (best) slopes.push(best.slope);
  }
  if (slopes.length < 3) return 0;
  slopes.sort((a, b) => a - b);
  return slopes[slopes.length >> 1]!;
}

/* Numbers and dates */

const MONEY = /(?<![\d.,])(?:₹|rs\.?|inr)?\s*(-?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|-?\d+(?:\.\d{1,2})?)(?![\d.,]*\d)(?:\s*\/-)?/gi;

type Found = { value: number; index: number; end: number; hasPaise: boolean };

function numbersIn(row: string): Found[] {
  return [...row.matchAll(MONEY)].map((m) => ({
    value: Number(m[1]!.replace(/,/g, "")),
    index: m.index,
    end: m.index + m[0].length,
    hasPaise: /\.\d{2}$/.test(m[1]!),
  }));
}

/** Undoes common misreads: a space inside "120. 00", O for 0 and the other way round. */
const clean = (row: string) =>
  row
    .replace(/(\d)\s*[.,]\s+(\d{2})(?!\d)/g, "$1.$2")
    .replace(/(?<=[\d.,])[oO](?=[\d.,oO]|\b)/g, "0")
    .replace(/(?<=\d)O(?=(ML|GM?|KG)\b)/g, "0") // 50OML
    .replace(/(?<=\p{L}{3})0(?=\p{L}|\s|$)/gu, "o") // SHAMPO0
    // ML Kit reads ₹ as F, among others. Only when it touches a price that ends the row.
    .replace(/(^|\s)[FRZ{<*?](?=\d[\d,]*(\.\d{1,2})?\s*(\/-)?\s*$)/, "$1₹")
    .replace(/[|]/g, " ");

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function isoDate(day: number, month: number, year: number): string | null {
  const full = year < 100 ? 2000 + year : year;
  const date = new Date(Date.UTC(full, month - 1, day));
  if (full < 2000 || full > 2099 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/** Indian slips write the day first. */
export function findDate(text: string): string | null {
  const ymd = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  if (ymd) return isoDate(Number(ymd[3]), Number(ymd[2]), Number(ymd[1]));
  const dmy = /\b(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?(20\d{2}|\d{2})\b/.exec(text);
  if (dmy) return isoDate(Number(dmy[1]), Number(dmy[2]), Number(dmy[3]));
  const named = /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-/.,']*(20\d{2}|\d{2})\b/i.exec(text);
  if (named) return isoDate(Number(named[1]), MONTHS.indexOf(named[2]!.toLowerCase()) + 1, Number(named[3]));
  const monthFirst = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/i.exec(text);
  if (monthFirst) return isoDate(Number(monthFirst[2]), MONTHS.indexOf(monthFirst[1]!.toLowerCase()) + 1, Number(monthFirst[3]));
  return null;
}

/* Row meaning */

const GRAND_TOTAL = /\b(grand\s*total|net\s*(amt|amount|payable|total)|total\s*(amt|amount|payable|due|bill)|bill\s*(amt|amount|total)|amount\s*(payable|paid|due)|to\s*pay|payable|you\s*paid|paid\s*(amount|to)|final\s*amount)\b/i;
const TOTAL = /\btota[l1i]\b/i;
/** Fuel slips print "Amount(Rs) : 1200.00" instead of a total. */
const LABELLED_AMOUNT = /^\s*(amount|amt|sale)\s*(\(.{1,5}\))?\s*[:=]/i;
const NOT_THE_TOTAL = /\b(sub\s*-?\s*tota[l1i]|total\s*(qty|quantity|items?|pcs|savings?|saved|discount|tax|gst|mrp)|you\s*saved|savings?)\b/i;
const CHARGE = /\b([csi]\s?-?gst|ut\s?gst|gst|vat|tax|cess|service\s*(charge|chg)|packing|packaging|delivery|platform\s*fee|convenience|handling|round(ed|ing)?\s*-?(off)?|tip)\b/i;
const DISCOUNT = /\b(discount|disc|coupon|promo|offer|less)\b/i;
const NOISE = /\b(gstin|fssai|cin|pan\s*no|invoice|bill\s*no|receipt\s*no|order\s*(no|id)|token|table|cashier|counter|phone|ph|tel|mob(ile)?\s*(no)?|contact|customer|address|pin\s*code|thank|visit|www|http|date|time|txn|transaction|utr|ref(erence)?\s*(no|id)?|upi\s*(id|ref)|hsn|terminal|tid|mid|rrn|auth|approval|batch|card\s*no|a\/c|account|change|tender(ed)?|cash|card|upi|paid|balance|qty|quantity|rate|price|mrp|particulars|description|amount|sr\.?\s*no|e\s*&\s*o\s*e|vehicle|nozzle|density|email|taxable|points?|volume|preset|litres?)\b|@/i;
const HEADER = /\b(item|particulars|description|product)s?\b.*\b(qty|rate|price|amt|amount|mrp|total)\b/i;

const lastAmount = (row: string): Found | null => numbersIn(row).at(-1) ?? null;

const isShouting = (s: string) => {
  const letters = s.replace(/[^\p{L}]/gu, "");
  return letters.length > 3 && letters === letters.toUpperCase();
};

function tidyName(raw: string): string {
  const name = raw
    .replace(/^[\s\d]{1,3}[.)\]:]\s*/, "") // "1." or "2)" numbering
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})%]+$/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return (isShouting(name) ? name.charAt(0) + name.slice(1).toLowerCase() : name).slice(0, 80);
}

const letterCount = (s: string) => (s.match(/\p{L}/gu) ?? []).length;

/** "Milk 2 x 30.00 60.00" becomes Milk, 60. Quantity and rate columns are dropped. */
function readItem(row: string): { name: string; amount: number } | null {
  const numbers = numbersIn(row);
  const amount = numbers.at(-1);
  if (!amount || amount.value <= 0) return null;
  // The amount has to be the last thing printed, apart from a tax letter.
  if (letterCount(row.slice(amount.end)) > 1) return null;

  let nameEnd = amount.index;
  for (const n of numbers.slice(0, -1).reverse()) {
    const between = row.slice(n.end, nameEnd);
    if (letterCount(between.replace(/\b(x|nos?|pcs?|kgs?|gm?|ltrs?|l|ml|rs|inr)\b/gi, "")) > 0) break;
    const unitGlued = /^(kgs?|gms?|g|ml|l|ltr)\b/i.test(row.slice(n.end));
    if (unitGlued && !n.hasPaise) break; // "Atta 5kg" is part of the name
    if (/\p{L}\d/u.test(row.slice(n.index - 1, n.index + 1))) break; // so is "Vitamin B12"
    nameEnd = n.index;
  }
  const name = tidyName(row.slice(0, nameEnd).replace(/\s(x|@|rs\.?|₹)\s*$/i, ""));
  return letterCount(name) >= 2 ? { name, amount: amount.value } : null;
}

const round = (n: number) => Math.round(n * 100) / 100;

function findTotal(rows: string[]): { value: number; row: number } | null {
  let best: { value: number; row: number; rank: number } | null = null;
  rows.forEach((row, i) => {
    if (NOT_THE_TOTAL.test(row)) return;
    const rank = GRAND_TOTAL.test(row) ? 2 : TOTAL.test(row) || LABELLED_AMOUNT.test(row) ? 1 : 0;
    if (!rank) return;
    // Large totals are often printed on the line below their label.
    const next = rows[i + 1] ?? "";
    const amount = lastAmount(row) ?? (letterCount(next.replace(/rs|inr/gi, "")) === 0 ? lastAmount(next) : null);
    if (!amount || amount.value <= 0) return;
    if (!best || rank > best.rank || (rank === best.rank && amount.value >= best.value)) {
      best = { value: amount.value, row: i, rank };
    }
  });
  return best;
}

function findMerchant(rows: string[]): string {
  const paidTo = rows.join("\n").match(/\bpaid\s*to\s*:?\s+([^\n]+)/i);
  if (paidTo) {
    const name = tidyName(paidTo[1]!.replace(MONEY, " "));
    if (letterCount(name) >= 3) return name;
  }
  for (const row of rows.slice(0, 6)) {
    if (/\b(tax\s*invoice|cash\s*memo|bill\s*of\s*supply|receipt|welcome|original|duplicate|estimate)\b/i.test(row)) continue;
    if (NOISE.test(row) || findDate(row)) continue;
    const name = tidyName(row);
    if (letterCount(name) < 3 || letterCount(name) <= name.length * 0.5) continue;
    return isShouting(row) ? name.replace(/(?<=\s)\p{L}/gu, (c) => c.toUpperCase()) : name;
  }
  return "";
}

/** The big amount on a UPI payment screenshot, which stands on a line of its own. */
function findPaidAmount(rows: string[]): number | null {
  if (!/\b(paid\s*to|payment\s*(successful|to)|transaction\s*(successful|id)|upi)\b/i.test(rows.join("\n"))) return null;
  const alone = rows.filter((r) => /^\s*(₹|rs\.?|inr)?\s*\d[\d,]{0,8}(\.\d{1,2})?\s*(\/-)?\s*$/i.test(r));
  const row = alone.find((r) => /₹|rs|inr/i.test(r)) ?? alone[0];
  const amount = row ? lastAmount(row) : null;
  return amount && amount.value > 0 && amount.value < 1_000_000 ? amount.value : null;
}

export function parseSlip(lines: OcrLine[]): SlipDraft {
  const rows = toRows(lines).map(clean);
  const text = rows.join("\n");
  const found = findTotal(rows);
  const merchant = findMerchant(rows);

  const header = rows.findIndex((r) => HEADER.test(r));
  const items: SlipDraft["items"] = [];
  let charges = 0;
  let discount = 0;
  let pendingName = "";

  rows.forEach((row, i) => {
    if (i <= header || (found && i >= found.row)) return;
    if (tidyName(row).toLowerCase() === merchant.toLowerCase() || findDate(row)) return;
    if (TOTAL.test(row) || NOT_THE_TOTAL.test(row)) return;
    const amount = lastAmount(row);
    // "CGST 2.5%" with no money after it has nothing to add.
    const isMoney = amount && !/^\s*%/.test(row.slice(amount.end));
    if (DISCOUNT.test(row) && isMoney) {
      discount += Math.abs(amount.value);
      return;
    }
    if (CHARGE.test(row) && !/gstin/i.test(row)) {
      if (isMoney) charges += amount.value;
      return;
    }
    if (NOISE.test(row)) {
      pendingName = "";
      return;
    }
    const item = readItem(row);
    if (item) {
      items.push(item);
      pendingName = "";
    } else if (pendingName && amount && letterCount(row.replace(/\b(x|nos?|pcs?|kgs?)\b/gi, "")) === 0) {
      // The name is on one line, with "2 x 30.00  60.00" below it.
      items.push({ name: pendingName, amount: amount.value });
      pendingName = "";
    } else {
      pendingName = i > header && header >= 0 && letterCount(row) >= 3 ? tidyName(row) : "";
    }
  });

  charges = round(charges);
  discount = round(discount);
  const total = found ? withoutRupeeSign(found.value, items, charges, discount) : findPaidAmount(rows);
  const product = /\bproduct\s*:\s*(\p{L}[\p{L} ]+)/iu.exec(text)?.[1];

  return {
    merchant,
    date: rows.map(findDate).find(Boolean) ?? null,
    items: reconcile(items, charges, discount, total, product ? tidyName(product) : merchant),
    total,
    method: /\b(upi|gpay|google\s*pay|phonepe|paytm|bhim)\b/i.test(text)
      ? "UPI"
      : /\b(visa|mastercard|rupay|credit|debit|card)\b/i.test(text)
        ? "CARD"
        : /\bcash\b(?!\s*memo)/i.test(text)
          ? "CASH"
          : null,
  };
}

const sumOf = (items: SlipDraft["items"]) => round(items.reduce((t, i) => t + i.amount, 0));
/** Bills are rounded to the rupee, so allow that much. */
const near = (a: number, b: number) => Math.abs(a - b) <= 1;

/**
 * OCR often reads "₹968" as "3968" or "2968". If the bill only adds up without
 * the first digit, and that digit looks like ₹, it was the rupee sign.
 */
function withoutRupeeSign(total: number, items: SlipDraft["items"], charges: number, discount: number): number {
  const shorter = Number(String(total).slice(1));
  if (items.length === 0 || !shorter || !/^[2378]/.test(String(total))) return total;
  const sum = sumOf(items);
  const possible = [sum, sum + charges, sum - discount, sum + charges - discount];
  return !possible.some((p) => near(p, total)) && possible.some((p) => near(p, shorter)) ? shorter : total;
}

/**
 * Taxes and discounts printed on a slip are sometimes already inside the item
 * prices. Add them only when doing so is what makes the bill match its total.
 */
function reconcile(
  items: SlipDraft["items"],
  charges: number,
  discount: number,
  total: number | null,
  fallbackName: string,
): SlipDraft["items"] {
  if (items.length === 0) return total ? [{ name: fallbackName || "Bill", amount: total }] : [];
  const extra = (charge: number, off: number) => [
    ...(charge ? [{ name: Math.abs(charge) < 1 ? "Round off" : "Taxes and charges", amount: charge }] : []),
    ...(off ? [{ name: "Discount", amount: -off }] : []),
  ];
  if (total === null) return [...items, ...extra(charges, discount)];

  const sum = sumOf(items);
  if (near(sum, total)) return items;
  for (const [c, d] of [[charges, discount], [charges, 0], [0, discount]] as const) {
    if (!near(sum + c - d, total)) continue;
    const settled = [...items, ...extra(c, d)];
    const off = round(total - (sum + c - d));
    return off ? [...settled, { name: "Round off", amount: off }] : settled;
  }
  return items; // the review screen shows the difference
}
