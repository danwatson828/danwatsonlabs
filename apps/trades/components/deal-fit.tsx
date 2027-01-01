import { SkillChips } from "@/components/skill-chips";
import { Th } from "@/components/tip";
import {
  fitRoster,
  NEED_RANK,
  place,
  roleText,
  SKILL_LABEL,
  skillRanks,
  SKILLS,
  winsWithTeam,
} from "@/lib/fit-player";
import type { PlayerCard } from "@/lib/league";

/**
 * A deal's players in the context of both teams (docs/evals/team-fit-v0.md): wins each one adds
 * to the roster he leaves and the one he joins, his role on the new team, and each team's skill
 * ranks before and after.
 */

interface Side {
  code: string;
  before: PlayerCard[];
  after: PlayerCard[];
  incoming: PlayerCard[];
}

export function DealFit({
  sides,
  league,
  opts,
}: {
  sides: [Side, Side];
  league: Record<string, PlayerCard[]>;
  opts: { perGs: number; winsPerPoint: number };
}) {
  const codes = sides.map((s) => s.code);
  const rest = Object.entries(league)
    .filter(([code]) => !codes.includes(code))
    .map(([, cards]) => fitRoster(cards));
  const teams = sides.map((s, i) => {
    const before = fitRoster(s.before);
    const after = fitRoster(s.after);
    const other = sides[1 - i]!;
    return {
      ...s,
      before,
      after,
      from: other.code,
      fromRoster: fitRoster(other.before),
      was: skillRanks(before, [...rest, fitRoster(other.before)]),
      now: skillRanks(after, [...rest, fitRoster(other.after)]),
    };
  });
  return (
    <>
      <section className="panel" aria-label="Player value to each team">
        <h2 className="panel-head">
          <span>Player value to each team</span>
          <span className="normal-case tracking-normal text-muted-foreground">
            wins added over 82 games
          </span>
        </h2>
        <div className="overflow-x-auto">
          <table className="dt">
            <thead>
              <tr>
                <Th>Player</Th>
                <Th num tip="Wins over 82 games his current team would lose without him.">
                  Old team
                </Th>
                <Th
                  num
                  tip="Wins over 82 games his new team would lose without him, after the deal. A deep team has better players to replace him with, so the same player adds less."
                >
                  New team
                </Th>
                <Th tip="Where his current Game Score ranks on the new roster.">
                  Role on new team
                </Th>
                <Th tip="Projected skills well above the average rotation player. Green: a skill the new team ranks 21st or lower in before the deal.">
                  Strengths
                </Th>
              </tr>
            </thead>
            <tbody>
              {teams.flatMap((t) =>
                t.incoming.map((c) => {
                  const old = winsWithTeam(t.fromRoster, c.key, opts);
                  const next = winsWithTeam(t.after, c.key, opts);
                  return (
                    <tr key={c.key}>
                      <td className="whitespace-nowrap">
                        <span className="font-semibold text-ink">{c.name}</span>{" "}
                        <span className="text-muted-foreground max-sm:block">
                          {t.from} → {t.code}
                        </span>
                      </td>
                      <td className="num">{old.toFixed(1)}</td>
                      <td
                        className={`num font-semibold ${next > old + 0.05 ? "text-accent" : next < old - 0.05 ? "text-low" : "text-ink"}`}
                      >
                        {next.toFixed(1)}
                      </td>
                      <td className="whitespace-nowrap sm:min-w-40 sm:whitespace-normal">
                        {roleText(t.after, c.key) ?? "No projection"}
                      </td>
                      <td className="min-w-40">
                        <SkillChips
                          card={c}
                          needs={t.was ? SKILLS.filter((k) => t.was![k] >= NEED_RANK) : []}
                        />
                      </td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" aria-label="Team skills, before and after">
        <h2 className="panel-head">
          <span>Team skills, before → after</span>
          <span className="normal-case tracking-normal text-muted-foreground">rank of 30</span>
        </h2>
        <table className="dt">
          <thead>
            <tr>
              <Th>Skill</Th>
              {teams.map((t) => (
                <Th key={t.code} num tip={`${t.code}'s rank of 30 before and after. 1st is best.`}>
                  {t.code}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SKILLS.map((k) => (
              <tr key={k}>
                <td title={SKILL_LABEL[k].tip}>{SKILL_LABEL[k].label}</td>
                {teams.map((t) => {
                  const a = t.was?.[k];
                  const b = t.now?.[k];
                  return (
                    <td key={t.code} className="num whitespace-nowrap">
                      {a && b ? (
                        <>
                          <span className="text-muted-foreground">{place(a)} → </span>
                          <strong
                            className={b < a ? "text-accent" : b > a ? "text-low" : "text-ink"}
                          >
                            {place(b)}
                          </strong>
                        </>
                      ) : (
                        "–"
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t px-3 py-1.5 text-footer text-muted-foreground">
          From the projected stats of each team&apos;s top eight, weighted by minutes. Skills
          aren&apos;t in the win numbers: on past seasons, roster balance moved the forecast very
          little.
        </p>
      </section>
    </>
  );
}
