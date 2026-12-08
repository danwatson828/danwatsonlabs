import { TEAMS } from "@/lib/league";
import { assetsOf, curveValues, holdingsOf, outlookOf, PICKS, slotOdds, YEARS } from "@/lib/draft";

/**
 * Every team's draft picks as JSON, built once, for the trade lab: the assets each team holds,
 * the Stepien holdings, each team's slot odds by year, the value of each slot, and who makes
 * each pick most often.
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json({
    years: YEARS,
    curve: curveValues().map((v) => Math.round(v)),
    odds: slotOdds(),
    made: Object.fromEntries(
      PICKS.map((p) => {
        const h = outlookOf(p).holders[0];
        return [
          `${p.year}-${p.round}-${p.original}`,
          h ? [h.team, Math.round(h.p * 100) / 100] : null,
        ];
      }),
    ),
    teams: Object.fromEntries(
      TEAMS.map((t) => [t.code, { assets: assetsOf(t.code), holdings: holdingsOf(t.code) }]),
    ),
  });
}
