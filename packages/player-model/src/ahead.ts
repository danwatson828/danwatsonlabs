import type { AgingCurve } from "./aging";

/**
 * Value over time (docs/prd/front-office-workflows.md): Game Score per game for the projected
 * season and the ones after it. Each later season adds the age curve's one-year change at his
 * age that season, scaled from per-36 to his projected minutes, which are held level. Floored
 * at zero. Without an age, the projection is held flat.
 *
 * Read with care: errors grow with each year out, and minutes will change in ways this ignores.
 */
export interface SeasonAhead {
  season: number;
  /** Age on Feb 1 of the season, if known. */
  age?: number;
  gameScore: number;
}

export function projectAhead(
  next: { season: number; gameScore: number; mpg: number },
  ageLastSeason: number | undefined,
  curve: AgingCurve,
  seasons: number,
): SeasonAhead[] {
  const rows: SeasonAhead[] = [];
  let gs = next.gameScore;
  for (let k = 0; k < seasons; k++) {
    const age = ageLastSeason === undefined ? undefined : ageLastSeason + 1 + k;
    if (k > 0 && age !== undefined) gs = Math.max(0, gs + (curve.at(age - 1) * next.mpg) / 36);
    rows.push({ season: next.season + k, age, gameScore: gs });
  }
  return rows;
}
