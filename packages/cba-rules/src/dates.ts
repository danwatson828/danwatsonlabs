/** ISO calendar dates ("YYYY-MM-DD"), compared as strings. Time periods count calendar days (Art. XLII §2). */

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { y: y!, m: m!, d: d! };
};

const fmt = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function addDays(iso: string, days: number): string {
  const { y, m, d } = parse(iso);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/**
 * Same day of the month, `months` later. When that day doesn't exist (Nov 30 + 3 months),
 * uses the month's last day. The CBA doesn't say; see trade-rules.md, Not verified.
 */
export function addMonths(iso: string, months: number): string {
  const { y, m, d } = parse(iso);
  const total = m - 1 + months;
  const ny = y + Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fmt(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** First calendar year of the Salary Cap Year (July 1 – June 30) containing the date. */
export function capYearStart(iso: string): number {
  const { y, m } = parse(iso);
  return m >= 7 ? y : y - 1;
}

export const later = (a: string, b: string) => (a > b ? a : b);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function readable(iso: string): string {
  const { y, m, d } = parse(iso);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}
