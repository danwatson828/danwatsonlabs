import { nowGs } from "@/lib/now-gs";
import { PlayerName } from "@/components/player-name";
import { SkillChips } from "@/components/skill-chips";
import { Th } from "@/components/tip";
import { one, Panel } from "@/components/ui";
import { NEED_RANK, place, roleText, SKILL_LABEL, SKILLS } from "@/lib/fit-player";
import { teamRoster, teamSkillRanks, winsHere } from "@/lib/team-fit";
import type { PlayerCard } from "@/lib/league";

/**
 * A team's players in the context of that team (docs/evals/team-fit-v0.md): what each one adds
 * to this roster, his role on it, and how the roster's skills rank in the league.
 */

const signed1 = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;

export function RosterRoles({ code, cards }: { code: string; cards: PlayerCard[] }) {
  const roster = teamRoster(code);
  const ranks = teamSkillRanks(code);
  const needs = SKILLS.filter((k) => ranks[k] >= NEED_RANK);
  const rows = cards
    .map((c) => ({ c, wins: winsHere(code, c.key), gs: nowGs(c) ?? -Infinity }))
    .sort((a, b) => b.wins - a.wins || b.gs - a.gs);
  const most = Math.max(1, ...rows.map((r) => r.wins));
  const byMinutes = cards
    .filter((c) => c.season)
    .sort((a, b) => b.season!.mpg - a.season!.mpg)
    .map((c) => c.key);
  return (
    <Panel title="Player value to this team">
      <table className="dt">
        <thead>
          <tr>
            <Th>Player</Th>
            <Th term="winsAdded">Wins added</Th>
            <Th num term="currentGs">
              Current GS
            </Th>
            <Th tip="Where his current Game Score ranks on this roster, overall and at his position.">
              Role
            </Th>
            <Th num tip="Minutes a game this season, and his rank on the team.">
              Minutes
            </Th>
            <Th
              num
              tip="Share of the team's plays he finishes while he's on the floor, this season."
            >
              Usage
            </Th>
            <Th
              num
              tip="Team scoring margin per 48 minutes with him on the floor, minus with him off it, this season. It depends a lot on who he plays with. Shown after 400 minutes of each."
            >
              On/off
            </Th>
            <Th tip="Projected skills well above the average rotation player. Green: a skill this team ranks 21st or lower in.">
              Strengths
            </Th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ c, wins }) => (
            <tr key={c.key}>
              <td className="whitespace-nowrap">
                <PlayerName card={c} />
              </td>
              <td>
                <span className="flex items-center gap-2">
                  <span className="w-7 text-right font-semibold tabular-nums text-ink">
                    {one(wins)}
                  </span>
                  <span
                    className="h-1.5 w-10 shrink-0 rounded-full bg-slot max-sm:hidden"
                    aria-hidden
                  >
                    <span
                      className="block h-full rounded-full bg-series-1"
                      style={{ width: `${(100 * wins) / most}%` }}
                    />
                  </span>
                </span>
              </td>
              <td className="num whitespace-nowrap">
                {nowGs(c) === undefined ? (
                  "–"
                ) : (
                  <>
                    <span className="text-ink">{one(nowGs(c))}</span>{" "}
                    <span className="text-muted-foreground">({one(c.gs ?? c.rookie?.gs)})</span>
                  </>
                )}
              </td>
              <td className="whitespace-nowrap sm:min-w-40 sm:whitespace-normal">
                {roleText(roster, c.key) ?? "No projection"}
              </td>
              <td className="num whitespace-nowrap">
                {c.season ? (
                  <>
                    {one(c.season.mpg)}{" "}
                    <span className="text-muted-foreground">
                      ({place(byMinutes.indexOf(c.key) + 1)})
                    </span>
                  </>
                ) : (
                  "–"
                )}
              </td>
              <td className="num">
                {c.season?.usg !== undefined ? `${Math.round(100 * c.season.usg)}%` : "–"}
              </td>
              <td className="num">
                {c.season?.onOff !== undefined ? signed1(c.season.onOff) : "–"}
              </td>
              <td className="min-w-40">
                <SkillChips card={c} needs={needs} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-3 py-2 text-footer text-muted-foreground">
        Current GS: his projection, in parentheses, updated by this season&apos;s games. Wins added
        covers the eight highest, everyone healthy. A player outside them shows 0.0 even if he plays
        regular minutes.
      </p>
    </Panel>
  );
}

export function TeamSkills({ code, cards }: { code: string; cards: PlayerCard[] }) {
  const ranks = teamSkillRanks(code);
  const top = new Set(
    [...teamRoster(code)]
      .sort((a, b) => b.gs - a.gs)
      .slice(0, 8)
      .map((p) => p.key),
  );
  const rotation = cards.filter((c) => top.has(c.key) && c.skills);
  return (
    <Panel
      title="Team skills"
      action={<span className="text-footer text-muted-foreground">rank of 30</span>}
    >
      <table className="dt">
        <thead>
          <tr>
            <Th>Skill</Th>
            <Th num tip="1st is best. Ranked 21st or lower counts as a need.">
              Rank
            </Th>
            <Th tip="The rotation player who projects highest in it.">Leader</Th>
          </tr>
        </thead>
        <tbody>
          {[...SKILLS]
            .sort((a, b) => ranks[a] - ranks[b])
            .map((k) => {
              const lead = rotation.toSorted((a, b) => b.skills![k] - a.skills![k])[0];
              return (
                <tr key={k}>
                  <td title={SKILL_LABEL[k].tip}>{SKILL_LABEL[k].label}</td>
                  <td
                    className={`num font-semibold ${ranks[k] >= NEED_RANK ? "text-low" : ranks[k] <= 10 ? "text-accent" : "text-ink"}`}
                  >
                    {place(ranks[k])}
                  </td>
                  <td className="whitespace-nowrap">{lead ? lead.name.split(" ").at(-1) : "–"}</td>
                </tr>
              );
            })}
        </tbody>
      </table>
      <p className="px-3 py-2 text-footer text-muted-foreground">
        From the projected stats of the top eight players, weighted by minutes. These don&apos;t
        change the win forecast: on past seasons, roster balance moved it very little.
      </p>
    </Panel>
  );
}
