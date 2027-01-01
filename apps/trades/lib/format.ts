/** Dollars in millions, with the minus before the dollar sign: −$0.3M. */
export function money(n: number, digits = 1) {
  const size = (Math.abs(n) / 1_000_000).toFixed(digits);
  return `${n < 0 && Number(size) > 0 ? "−" : ""}$${size}M`;
}
