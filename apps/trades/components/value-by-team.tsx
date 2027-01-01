import Link from "next/link";
import { TeamLogo } from "@/components/team-mark";
import { Th } from "@/components/tip";
import { one, Panel } from "@/components/ui";
import { NEED_RANK, roleText, SKILL_LABEL, SKILLS, strengthsOf } from "@/lib/fit-player";
import { TEAMS, type PlayerCard } from "@/lib/league";
import { joined, teamRoster, teamSkillRanks, winsAdded, winsHere } from "@/lib/team-fit";

const SHOWN = 5;

/**
 * What one player adds to each team (docs/evals/team-fit-v0.md): his own team first, then the
 * others by wins added, with teams that rank low in his strengths breaking ties.
 */
export function ValueByTeam({ card }: { card: PlayerCard }) {
  const strong = strengthsOf(card);
  const rows = TEAMS.map(({ code }) => {
    const ranks = teamSkillRanks(code);
    const needs = SKILLS.filter((k) => ranks[k] >= NEED_RANK);
    const own = code === card.team;
    return {
      code,
      own,
      needs,
      wins: own ? winsHere(code, card.key) : winsAdded(code, card),
      role: roleText(own ? teamRoster(code) : joined(code, card), card.key),
      met: strong.filter((k) => needs.includes(k)).length,
    };
  }).sort((a, b) => b.wins - a.wins || b.met - a.met);
  const mine = rows.find((r) => r.own);
  const others = rows.filter((r) => !r.own);
  const shown = [...(mine ? [mine] : []), ...others.slice(0, SHOWN)];
  return (
    <Panel
      title="Value by team"
      action={
        <span className="text-footer text-muted-foreground">
          {mine ? `${card.team}, then the ` : ""}top {SHOWN}
          {mine ? " others" : ""}
        </span>
      }
    >
      <table className="dt">
        <thead>
          <tr>
            <Th>Team</Th>
            <Th num term="winsAdded">
              Wins added
            </Th>
            <Th tip="Where his projection would rank on that roster.">Role</Th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.code}>
              <td>
                <Link
                  href={
                    r.own
                      ? `/team/${r.code}/roster`
                      : `/team/${r.code}/trade?with=${card.team}&get=${encodeURIComponent(card.key)}`
                  }
                  className="inline-flex items-center gap-1 font-semibold text-ink hover:underline"
                >
                  <TeamLogo code={r.code} />
                  {r.code}
                </Link>
              </td>
              <td className="num font-semibold text-ink">{one(r.wins)}</td>
              <td>
                {r.role ?? "–"}
                {r.met > 0 && (
                  <span className="block text-footer text-accent">
                    {r.own ? "Covers a need" : "Fills a need"}:{" "}
                    {strong
                      .filter((k) => r.needs.includes(k))
                      .map((k) => SKILL_LABEL[k].short.toLowerCase())
                      .join(", ")}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-3 py-2 text-footer text-muted-foreground">
        Across the {others.length} {mine ? "other " : ""}teams he&apos;d add{" "}
        {one(others.at(-1)!.wins)} to {one(others[0]!.wins)} wins over 82 games, before counting who
        goes out in a trade.
      </p>
    </Panel>
  );
}
