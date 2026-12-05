/**
 * Market value: the salary a level of production draws in this league now
 * (docs/prd/front-office-workflows.md). Minimum-level players are those paid no more than
 * `minimumCeiling` (the top of the minimum scale, Art. II §6). Replacement level is their median
 * Game Score per game, and the floor their median salary. Above replacement, salary rises in a
 * straight line from (replacement, floor), fitted by least squares on everyone paid more.
 *
 * Read with care: salaries were set when contracts were signed, so rookie-scale deals (cheap)
 * and old deals for declining players (dear) both pull on the fit. That's the market as it
 * stands, not a fair price for a new contract.
 */

export interface PaidPlayer {
  /** Projected Game Score per game. */
  gameScore: number;
  salary: number;
}

export interface MarketValue {
  /** Game Score per game a minimum-salary player gives. */
  replacement: number;
  /** What a replacement-level player is paid: the median salary of minimum-level players. */
  floor: number;
  /** Salary the market pays per point of Game Score above replacement. */
  dollarsPerPoint: number;
  /** Market salary for a Game Score, between the minimum and the max. */
  at(gameScore: number): number;
  n: number;
  nMinimum: number;
}

const MIN_PLAYERS_FOR_REPLACEMENT = 4;

const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo]! + (s[Math.ceil(i)]! - s[lo]!) * (i - lo);
};

export function fitMarketValue(
  players: PaidPlayer[],
  opts: { minimumSalary: number; minimumCeiling: number; maximumSalary: number },
): MarketValue {
  const { minimumSalary, minimumCeiling, maximumSalary } = opts;
  const atMin = players.filter((p) => p.salary <= minimumCeiling);
  const enough = atMin.length >= MIN_PLAYERS_FOR_REPLACEMENT;
  const replacement = enough
    ? quantile(
        atMin.map((p) => p.gameScore),
        0.5,
      )
    : quantile(
        players.map((p) => p.gameScore),
        0.2,
      );
  const floor = enough
    ? quantile(
        atMin.map((p) => p.salary),
        0.5,
      )
    : minimumSalary;

  // Least squares through (replacement, floor): slope = Σ x·y / Σ x².
  let xy = 0;
  let xx = 0;
  for (const p of players) {
    if (p.salary <= minimumCeiling) continue;
    const x = p.gameScore - replacement;
    if (x <= 0) continue;
    xy += x * (p.salary - floor);
    xx += x * x;
  }
  const dollarsPerPoint = xx > 0 ? xy / xx : 0;

  return {
    replacement,
    floor,
    dollarsPerPoint,
    at: (g) =>
      Math.min(maximumSalary, Math.round(floor + Math.max(0, g - replacement) * dollarsPerPoint)),
    n: players.length,
    nMinimum: atMin.length,
  };
}
