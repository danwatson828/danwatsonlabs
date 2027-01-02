/**
 * Salary caps from 2022-23 on, from NBA releases. The CBA grows several scales (rookie,
 * minimum) by each year's cap increase, starting from 2022-23 amounts in its exhibits.
 */
export const CAP_BY_SEASON: Record<string, number> = {
  "2022-23": 123_655_000,
  "2023-24": 136_021_000,
  "2024-25": 140_588_000,
  "2025-26": 154_647_000,
  "2026-27": 164_961_000,
};

/**
 * Grow a 2022-23 baseline amount to `season`, rounding each year with `round`. A season whose cap
 * isn't set yet takes the last published amount and grows it to `projectedCap`.
 */
export function growWithCap(
  baseline: number,
  season: string,
  round: (n: number) => number,
  projectedCap?: number,
): number {
  const seasons = Object.keys(CAP_BY_SEASON).sort();
  const last = seasons.at(-1)!;
  const ahead = season > last && projectedCap !== undefined;
  const end = ahead ? seasons.length - 1 : seasons.indexOf(season);
  if (end < 0) throw new Error(`No cap history for ${season}`);
  let amount = baseline;
  for (let i = 1; i <= end; i++) {
    amount = round((amount * CAP_BY_SEASON[seasons[i]!]!) / CAP_BY_SEASON[seasons[i - 1]!]!);
  }
  return ahead ? round((amount * projectedCap) / CAP_BY_SEASON[last]!) : amount;
}

/** Compound yearly rise in the cap over the last `years` published seasons. */
export function recentCapGrowth(years = 3): number {
  const caps = Object.keys(CAP_BY_SEASON)
    .sort()
    .map((s) => CAP_BY_SEASON[s]!);
  if (years < 1 || years >= caps.length) throw new Error(`Need 1–${caps.length - 1} years`);
  return (caps.at(-1)! / caps.at(-1 - years)!) ** (1 / years) - 1;
}
