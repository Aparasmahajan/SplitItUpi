/** Dates are plain YYYY-MM-DD strings, so they never shift with the server's time zone. */
export const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const DAY_MS = 86_400_000;
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);

export const isRealDate = (date: string) =>
  DATE.test(date) && new Date(utc(date)).toISOString().slice(0, 10) === date;

/** Today in India, wherever the server runs. */
export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export const monthOf = (date: string) => date.slice(0, 7);
export const dayOf = (date: string) => Number(date.slice(8, 10));
export const daysApart = (a: string, b: string) => Math.abs(utc(a) - utc(b)) / DAY_MS;
export const addDays = (date: string, days: number) =>
  new Date(utc(date) + days * DAY_MS).toISOString().slice(0, 10);

export function addMonths(month: string, count: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + count, 1)).toISOString().slice(0, 7);
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const format = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" });
const dayMonth = format({ day: "numeric", month: "short" });
const monthName = format({ month: "long" });
export const formatDay = (date: string) => dayMonth.format(utc(date));
export const formatMonth = (month: string) => monthName.format(utc(`${month}-01`));
