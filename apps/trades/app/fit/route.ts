import { booksOf, TEAMS } from "@/lib/league";
import { nowGs } from "@/lib/now-gs";
import { valueByTeam, type FitSummary } from "@/lib/team-fit";

/** Every player's value to his team and the next three, as JSON for the player side panel. */
export const dynamic = "force-static";

export function GET() {
  const out: Record<string, FitSummary> = {};
  for (const { code } of TEAMS)
    for (const card of booksOf(code)) {
      if (nowGs(card) === undefined) continue;
      const rows = valueByTeam(card);
      const pick = ({ code, wins, role, met }: (typeof rows)[number]) => ({
        code,
        wins: Math.round(wins * 10) / 10,
        role,
        met,
      });
      const own = rows.find((r) => r.own);
      if (own)
        out[card.key] = {
          own: pick(own),
          others: rows
            .filter((r) => !r.own)
            .slice(0, 3)
            .map(pick),
        };
    }
  return Response.json(out);
}
