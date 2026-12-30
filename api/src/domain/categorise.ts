import type { Category, Spend } from "../types";

/**
 * Checked top to bottom, first match wins, so specific phrases sit above the
 * general words they contain ("gas bill" before "gas").
 */
const KEYWORDS: [Category, string[]][] = [
  ["Bills", ["electricity", "water bill", "gas bill", "gas cylinder", "lpg", "indane", "broadband", "wifi", "internet", "recharge", "postpaid", "prepaid", "airtel", "jio", "vodafone", "bsnl", "dth", "tata play", "insurance", "premium", "emi", "maintenance", "phone bill", "mobile bill"]],
  ["Rent", ["rent", "house rent", "room rent", "hostel fee", "pg fee"]],
  ["Health", ["medicine", "pharmacy", "chemist", "medical", "doctor", "hospital", "clinic", "apollo", "medplus", "1mg", "pharmeasy", "dolo", "paracetamol", "crocin", "tablet", "syrup", "capsule", "lab test", "blood test", "dentist", "gym"]],
  ["Travel", ["flight", "indigo", "air india", "hotel booking", "oyo", "makemytrip", "goibibo", "irctc", "train ticket", "airbnb", "resort", "visa fee"]],
  ["Transport", ["petrol", "diesel", "cng", "fuel", "uber", "ola", "rapido", "auto", "cab", "taxi", "metro", "bus", "parking", "toll", "fastag", "indian oil", "iocl", "bharat petroleum", "bpcl", "hindustan petroleum", "hpcl", "bike service", "car service", "puncture"]],
  ["Education", ["school", "college", "tuition", "course", "exam fee", "textbook", "notebook", "stationery", "pen", "pencil", "udemy", "coaching", "xerox", "photocopy"]],
  ["Entertainment", ["movie", "cinema", "pvr", "inox", "netflix", "hotstar", "prime video", "spotify", "bookmyshow", "concert", "game", "popcorn", "youtube premium"]],
  ["Personal care", ["salon", "haircut", "parlour", "barber", "shampoo", "soap", "toothpaste", "toothbrush", "face wash", "facewash", "deodorant", "sunscreen", "moisturiser", "lotion", "razor", "sanitary", "perfume", "conditioner"]],
  ["Eating out", ["swiggy", "zomato", "restaurant", "cafe", "coffee", "tea", "chai", "samosa", "pizza", "burger", "biryani", "dosa", "idli", "vada", "thali", "lunch", "dinner", "breakfast", "meal", "momo", "noodles", "fried rice", "paneer tikka", "naan", "roti", "ice cream", "juice", "shake", "lassi", "dhaba", "bakery", "mcdonald", "domino", "kfc", "starbucks", "haldiram", "sandwich", "rolls", "chaat", "pav bhaji", "vada pav", "beer", "dal makhani", "manchurian", "tikka", "kebab", "snack"]],
  ["Groceries", ["grocery", "groceries", "kirana", "supermarket", "dmart", "d mart", "big bazaar", "reliance fresh", "reliance smart", "more retail", "bigbasket", "blinkit", "zepto", "instamart", "spencer", "nature basket", "milk", "curd", "dahi", "paneer", "butter", "ghee", "cheese", "bread", "egg", "atta", "rice", "dal", "toor", "moong", "chana", "sugar", "salt", "oil", "masala", "haldi", "jeera", "vegetable", "sabzi", "onion", "potato", "tomato", "fruit", "apple", "banana", "mango", "chicken", "mutton", "fish", "biscuit", "maggi", "poha", "besan", "suji", "detergent", "surf", "vim", "harpic", "parle", "amul", "namkeen", "chips", "water bottle", "bisleri", "cold drink"]],
  ["Shopping", ["amazon", "flipkart", "myntra", "ajio", "meesho", "clothes", "shirt", "tshirt", "jeans", "kurta", "saree", "dress", "shoe", "sandal", "watch", "bag", "phone", "mobile", "laptop", "charger", "earphone", "headphone", "furniture", "croma", "reliance digital", "decathlon", "lifestyle", "westside", "zudio", "trends", "gift", "toy"]],
];

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

const singular = (word: string) =>
  word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;

const QUANTITY = /^\d+([.,]\d+)?(kgs?|g|gm|gms|ml|l|ltr|pcs?|nos?|x|pkt|pack)?$/;
const UNIT = new Set(["kg", "g", "gm", "gram", "ml", "l", "ltr", "litre", "pc", "pcs", "no", "pkt", "pack", "x"]);

/** One key for "Samosa", "2 samosas" and "SAMOSA 2pc", so they group as one item. */
export function itemKey(name: string): string {
  const all = words(name).map(singular);
  const kept = all.filter((w) => !QUANTITY.test(w) && !UNIT.has(w));
  return (kept.length ? kept : all).join(" ");
}

const INDEX = KEYWORDS.map(
  ([category, list]) => [category, list.map((k) => ` ${words(k).map(singular).join(" ")} `)] as const,
);

function fromKeywords(text: string): Category | null {
  const padded = ` ${words(text).map(singular).join(" ")} `;
  for (const [category, list] of INDEX) {
    if (list.some((k) => padded.includes(k))) return category;
  }
  return null;
}

export type Suggestion = { category: Category; from: "history" | "keyword" | "none" };

/** Lines that belong to the whole bill rather than being something bought. */
const BILL_LINE = /^(taxes and charges|round off|discount|not itemised)$/i;

/** Suggests a category per item. Tax and discount lines follow the biggest item on the bill. */
export function suggestForBill(
  history: Spend[],
  items: { name: string; amount: number; category?: Category }[],
  merchant: string,
): Suggestion[] {
  const suggest = buildCategoriser(history);
  const found = items.map((i) => suggest(i.name, merchant));
  let main = -1;
  items.forEach((item, i) => {
    if (!BILL_LINE.test(item.name) && (main < 0 || item.amount > items[main]!.amount)) main = i;
  });
  if (main < 0) return found;
  const category = items[main]!.category ?? found[main]!.category;
  return found.map((s, i) => (BILL_LINE.test(items[i]!.name) ? { category, from: found[main]!.from } : s));
}

/** Learns from what this person chose before, then falls back to the word list. */
export function buildCategoriser(history: Spend[]) {
  const byItem = new Map<string, Category>();
  const byMerchant = new Map<string, Category>();
  // Oldest first, so the latest choice wins.
  for (const spend of [...history].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) {
    for (const item of spend.items) {
      if (item.category === "Other") continue;
      byItem.set(itemKey(item.name), item.category);
      if (spend.merchant) byMerchant.set(itemKey(spend.merchant), item.category);
    }
  }
  return (item: string, merchant = ""): Suggestion => {
    const learned = byItem.get(itemKey(item));
    if (learned) return { category: learned, from: "history" };
    const matched = fromKeywords(item);
    if (matched) return { category: matched, from: "keyword" };
    if (merchant) {
      const shop = byMerchant.get(itemKey(merchant));
      if (shop) return { category: shop, from: "history" };
      const shopMatched = fromKeywords(merchant);
      if (shopMatched) return { category: shopMatched, from: "keyword" };
    }
    return { category: "Other", from: "none" };
  };
}
