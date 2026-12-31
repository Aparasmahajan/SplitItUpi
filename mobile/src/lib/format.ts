const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const rupees = (amount: number) => {
  const size = Math.abs(amount);
  const text = Number.isInteger(size) ? whole.format(size) : exact.format(size);
  return `${amount < 0 ? "−" : ""}₹${text}`;
};
export const roundRupees = (amount: number) => rupees(Math.round(amount));

/** Reads what someone typed into an amount box. Null when it isn't a number. */
export function toAmount(text: string): number | null {
  const cleaned = text.replace(/[₹,\s]/g, "");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(cleaned) ? Math.round(Number(cleaned) * 100) / 100 : null;
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDate(new Date());
export const thisMonth = () => today().slice(0, 7);

/** Noon avoids any daylight-saving edge when moving by days. */
export const parseDate = (iso: string) => new Date(`${iso.length === 7 ? `${iso}-01` : iso}T12:00:00`);
export function addMonths(month: string, count: number): string {
  const d = parseDate(month);
  d.setMonth(d.getMonth() + count);
  return isoDate(d).slice(0, 7);
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1]!;
export const shortMonth = (month: string) => monthName(month).slice(0, 3);
export const monthTitle = (month: string) =>
  month.slice(0, 4) === today().slice(0, 4) ? monthName(month) : `${monthName(month)} ${month.slice(0, 4)}`;
export function dayTitle(iso: string): string {
  if (iso === today()) return "Today";
  const d = parseDate(iso);
  const year = iso.slice(0, 4) === today().slice(0, 4) ? "" : ` ${iso.slice(0, 4)}`;
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${shortMonth(iso)}${year}`;
}
