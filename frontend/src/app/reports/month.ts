import type { DateRange } from "@/lib/api";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));

/** "November 2026" (long) or "Nov 2026" (short) for a "YYYY-MM-DD" date. */
export const monthName = (date: string, style: "long" | "short" = "long") =>
  new Date(`${date.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-US", { month: style, year: "numeric" });

/** First and last day of the calendar month "YYYY-MM" plus `shift` months. */
export function monthBounds(month: string, shift = 0): [string, string] {
  const [y, m] = month.split("-").map(Number);
  return [iso(utc(y, m - 1 + shift, 1)), iso(utc(y, m + shift, 0))];
}

/** The newest month the stored data covers completely, as "YYYY-MM" (same rule as the backend). */
export function lastFullMonth(dataEnd: string): string {
  const next = new Date(`${dataEnd}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return iso(utc(next.getUTCFullYear(), next.getUTCMonth(), 0)).slice(0, 7);
}

/** Months from `newest` back to the one holding `dataStart`, newest first ("YYYY-MM"). */
export function monthsBack(newest: string, dataStart: string): string[] {
  const out: string[] = [];
  for (let m = newest; m >= dataStart.slice(0, 7) && out.length < 18; m = monthBounds(m, -1)[0].slice(0, 7)) out.push(m);
  return out;
}

/** The month as a DateRange compared with `against` months earlier (1 = last month, 12 = same month last year). */
export function monthRange(month: string, against: 1 | 12): DateRange {
  const [start, end] = monthBounds(month);
  const [compareStart, compareEnd] = monthBounds(month, -against);
  return { days: 0, start, end, compare: "custom", compareStart, compareEnd };
}
