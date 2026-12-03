const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** Intl writes a hyphen; a true minus lines up with digits. */
const minus = (s: string) => s.replace("-", "−");

export const dollars = (n: number) => minus(usd.format(n));
export const count = (n: number) => minus(whole.format(n));
export const percent = (n: number, digits = 1) => minus(`${(n * 100).toFixed(digits)}%`);

export function compactDollars(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (a >= 999.95e6) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 999.5e3) return `${sign}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(0)}K`;
  return `${sign}$${a.toFixed(0)}`;
}

export const signed = (text: string, n: number) => (n > 0 ? `+${text}` : text);
export const trackName = (t: string) => (t === "ENHANCED" ? "ENHANCED" : t.replace("_", " "));

/** A label inside a sentence: "Total spend" is lowered, "ED visits" isn't. */
export const inSentence = (label: string) =>
  label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
