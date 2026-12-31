import Link from "next/link";
import { problems } from "@dwl/gamecall-engine";
import { CHOICE, signed } from "@/lib/coach-text";
import {
  clockText,
  downText,
  playText,
  toSituation,
  type Call,
  type GameFile,
  type Play,
} from "@/lib/games";
import type { Choice } from "@/lib/coaches";
import { league } from "@/lib/league";

const percent = (x: number) => `${x.toFixed(1)}%`;

/** Both teams' chances before the play, and which way it went. */
function Chances({ game, play }: { game: GameFile; play: Play }) {
  if (play.chance === null)
    return (
      <p className="text-sm">The model has no number here: second or third down in overtime.</p>
    );
  const { change } = play;
  const gainer =
    change === null || Math.abs(change) < 0.05 ? null : change > 0 ? game.home : game.away;
  return (
    <p className="flex flex-wrap justify-between gap-x-4 tabular-nums">
      <span>
        {game.away} {percent(100 - play.chance)} · {game.home} {percent(play.chance)}
      </span>
      <span className="font-semibold text-ink">
        {change === null ? "" : gainer ? `${gainer} ${signed(Math.abs(change))}` : "No change"}
      </span>
    </p>
  );
}

const NAME: Record<Choice, string> = {
  go: "going for it",
  field_goal: "a field goal",
  punt: "a punt",
  extra_point: "the extra point",
  two_point: "going for two",
};

/** The model's answer, as a headline. */
function verdict(call: Call): string {
  const [best, next] = [...call.options].sort((a, b) => b[1] - a[1]);
  const lean = NAME[best![0]];
  const start = lean[0]!.toUpperCase() + lean.slice(1);
  if (call.label === "none") return "No verdict here.";
  if (call.label === "close") return "A close call.";
  return best![0] === call.chosen
    ? `The right call${next ? `, by ${(best![1] - next[1]).toFixed(1)} points` : ""}.`
    : `${start} was ${call.cost.toFixed(1)} points better.`;
}
/** What stands behind the headline. */
function because(call: Call): string {
  const best = [...call.options].sort((a, b) => b[1] - a[1])[0]![0];
  if (call.label === "none")
    return `The model leans toward ${NAME[best]}, but it isn't tested well enough here to call it.`;
  if (call.label === "close") return "The model can't separate the top options.";
  return "That's the model's estimate, and it's clear about it.";
}

/** Why the main tool would say something else, when it would. */
function whyNot(game: GameFile, p: Play): string {
  if (p.quarter > 4)
    return "The main tool uses today's overtime rules, so it can't open past overtime plays.";
  if (game.playoffs) return "The main tool doesn't cover the playoffs, so it can't open this play.";
  return `The main tool uses ${league.season} rules and kicking, and it would give a different answer for this play.`;
}

function Options({ game, play, call }: { game: GameFile; play: Play; call: Call }) {
  const top = Math.max(...call.options.map(([, v]) => v));
  const situation = call.opens ? toSituation(game, play, league) : null;
  const opens = situation && problems(situation).length === 0;
  const us = play.homeBall ? game.home : game.away;
  return (
    <div>
      <table className="w-full table-fixed text-left tabular-nums">
        <thead className="border-b-2 border-ink text-sm text-muted-foreground">
          <tr>
            <th scope="col" className="w-32 py-1.5 font-normal">
              Option
            </th>
            <td />
            <th scope="col" className="w-20 py-1.5 text-right font-normal">
              {us} wins
            </th>
          </tr>
        </thead>
        <tbody>
          {[...call.options]
            .sort((x, y) => y[1] - x[1])
            .map(([option, value]) => {
              // Blue only where the model stands behind it, as on the call page.
              const strong = value === top && call.label === "clear";
              return (
                <tr
                  key={option}
                  className={`h-13 border-b ${strong ? "bg-accent-soft shadow-[inset_4px_0_var(--accent)]" : ""}`}
                >
                  <th scope="row" className={`font-bold text-ink ${strong ? "pl-3" : ""}`}>
                    {CHOICE[option]}
                    {option === call.chosen && (
                      <span className="block text-sm font-normal text-muted-foreground">
                        {us} chose this
                      </span>
                    )}
                  </th>
                  <td aria-hidden>
                    <span
                      className={`block h-3 ${strong ? "bg-accent" : "bg-muted-foreground/60"}`}
                      style={{ width: `${(100 * value) / Math.max(top, 1)}%` }}
                    />
                  </td>
                  <td
                    className={`pr-2 text-right text-xl font-bold ${strong ? "text-accent" : "text-ink"}`}
                  >
                    {percent(value)}
                  </td>
                </tr>
              );
            })}
        </tbody>
      </table>
      {opens ? (
        <Link
          href={`/call?play=${game.id}.${play.index}`}
          prefetch={false}
          className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4"
        >
          Open this play in the main tool
        </Link>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">{whyNot(game, play)}</p>
      )}
    </div>
  );
}

export function PlayText({ game, play }: { game: GameFile; play: Play }) {
  return (
    <>
      <span className="block text-sm text-muted-foreground tabular-nums">
        {clockText(play)} · {game.away} {play.score[1]}, {game.home} {play.score[0]} ·{" "}
        {downText(play)}
      </span>
      <span className="text-ink">{playText(play, game)}</span>
    </>
  );
}

export function PlayCard({ game, play }: { game: GameFile; play: Play }) {
  const us = play.homeBall ? game.home : game.away;
  return (
    <div className="min-h-36 space-y-3" aria-live="polite">
      <div>
        <h2 className="text-[1.625rem] leading-tight font-bold tracking-[-0.02em] text-ink">
          {play.call ? verdict(play.call) : `${playText(play, game)}.`}
        </h2>
        {play.call && (
          <p className="mt-1">
            {playText(play, game)}. {because(play.call)}
          </p>
        )}
      </div>
      <Chances game={game} play={play} />
      {play.call && <Options game={game} play={play} call={play.call} />}
      {play.run !== null && play.pass !== null && (
        <p className="text-sm">
          In spots like this, {us} wins {percent(play.run)} after an average run and{" "}
          {percent(play.pass)} after an average pass. That&apos;s what each has led to, not advice.
        </p>
      )}
      {play.weak && (
        <p className="bg-low-soft p-3 text-sm text-ink">
          Close games in the last 2:15 are the model&apos;s weakest spot, so treat these numbers
          loosely.
        </p>
      )}
    </div>
  );
}
