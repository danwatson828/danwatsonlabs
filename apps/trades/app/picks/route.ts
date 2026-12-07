import { TEAMS } from "@/lib/league";
import { assetsOf, curveValues, holdingsOf, slotOdds, YEARS } from "@/lib/draft";

/**
 * Every team's draft picks as JSON, built once, for the trade lab: the assets each team holds,
 * the Stepien holdings, each team's slot odds by year, and the value of each slot.
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json({
    years: YEARS,
    curve: curveValues().map((v) => Math.round(v)),
    odds: slotOdds(),
    teams: Object.fromEntries(
      TEAMS.map((t) => [t.code, { assets: assetsOf(t.code), holdings: holdingsOf(t.code) }]),
    ),
  });
}
