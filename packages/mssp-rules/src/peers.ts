export type Better = "higher" | "lower";

/** Linear interpolation between order statistics (Hyndman and Fan type 7). */
export function quantile(values: number[], share: number): number {
  if (values.length === 0) throw new RangeError("quantile needs at least one value");
  if (!(share >= 0 && share <= 1)) throw new RangeError("share must be between 0 and 1");
  const v = [...values].sort((a, b) => a - b);
  const at = (v.length - 1) * share;
  const low = Math.floor(at);
  const high = Math.min(low + 1, v.length - 1);
  return v[low]! + (v[high]! - v[low]!) * (at - low);
}

/** 0 to 100, where 100 is best: the share of peers this value beats, with ties counting half. */
export function percentileRank(value: number, peers: number[], better: Better): number {
  if (peers.length === 0) throw new RangeError("percentileRank needs at least one peer");
  let beaten = 0;
  for (const p of peers) {
    if (p === value) beaten += 0.5;
    else if (p < value === (better === "higher")) beaten += 1;
  }
  return (beaten / peers.length) * 100;
}

/** 1.2816 standard errors either side holds the middle 80% of sampling noise. */
const Z80 = 1.2816;

/** Percentiles this value could have had, given the standard error of its log rate. */
export function percentileRange(value: number, peers: number[], better: Better, logError: number) {
  const ends = [-Z80, Z80].map((z) =>
    percentileRank(value * Math.exp(z * logError), peers, better),
  );
  return { low: Math.min(...ends), high: Math.max(...ends) };
}

/** 1 is best. Counts the ACO itself; ties share the better rank. */
export function rankOf(value: number, peers: number[], better: Better) {
  const ahead = peers.filter((p) => (better === "higher" ? p > value : p < value)).length;
  return { rank: ahead + 1, of: peers.length + 1 };
}

/** The rate a peer at that percentile has. 100 is best, whichever way the measure runs. */
export function rateAtPercentile(peers: number[], percentile: number, better: Better): number {
  return quantile(peers, better === "higher" ? percentile / 100 : 1 - percentile / 100);
}

/**
 * Share of ACO-years that moved at least this far, in this direction, in one year.
 * `quantiles` holds the 0th to 100th percentiles of yearly change.
 */
export function shareWithChange(quantiles: number[], change: number): number {
  if (change === 0) return 1;
  const last = quantiles.length - 1;
  if (change < quantiles[0]! || change > quantiles[last]!) return 0;
  // Position of `change` among the quantiles, interpolated.
  let i = quantiles.findIndex((q) => q >= change);
  if (i > 0 && quantiles[i] !== change) {
    i -= 1 - (change - quantiles[i - 1]!) / (quantiles[i]! - quantiles[i - 1]!);
  }
  const below = i / last;
  return change < 0 ? below : 1 - below;
}
