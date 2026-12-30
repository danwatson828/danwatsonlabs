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

function verdict(call: Call): string {
  const best = [...call.options].sort((a, b) => b[1] - a[1])[0]![0];
  const lean = NAME[best];
  if (call.label === "none")
    return `The model leans toward ${lean}, but it isn't tested well enough here to call it.`;
  if (call.label === "close") return "A close call: the model can't separate the top options.";
  return best === call.chosen
    ? `A clear call, and the model agrees: ${lean}.`
    : `The model estimates ${lean} was clearly better, by ${call.cost.toFixed(1)} points.`;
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
    <div className="space-y-2">
      <ul className="space-y-1 tabular-nums" aria-label={`${us}'s chance of winning by choice`}>
        {call.options.map(([option, value]) => (
          <li
            key={option}
            className={`grid grid-cols-[8.5rem_1fr_3.5rem] items-center gap-2 ${option === call.chosen ? "font-semibold text-ink" : ""}`}
          >
            <span>
              {CHOICE[option]}
              {option === call.chosen && <span className="block text-sm font-normal">Chosen</span>}
            </span>
            <span className="h-2 rounded-full bg-slot">
              <span
                className={`block h-full rounded-full ${value === top ? "bg-accent" : "bg-muted-foreground"}`}
                style={{ width: `${value}%` }}
              />
            </span>
            <span className="text-right">{percent(value)}</span>
          </li>
        ))}
      </ul>
      <p>{verdict(call)}</p>
      {opens ? (
        <Link
          href={`/call?play=${game.id}.${play.index}`}
          prefetch={false}
          className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4"
        >
          Open this play in the main tool
        </Link>
      ) : (
        <p className="text-sm text-muted-foreground">{whyNot(game, play)}</p>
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
    <div className="min-h-36 space-y-3 rounded-card bg-panel p-4" aria-live="polite">
      <p>
        <PlayText game={game} play={play} />
      </p>
      <Chances game={game} play={play} />
      {play.call && <Options game={game} play={play} call={play.call} />}
      {play.run !== null && play.pass !== null && (
        <p className="text-sm">
          In spots like this, {us} wins {percent(play.run)} after an average run and{" "}
          {percent(play.pass)} after an average pass. That&apos;s what each has led to, not advice.
        </p>
      )}
      {play.weak && (
        <p className="rounded-md bg-low-soft p-3 text-sm text-ink">
          Close games in the last 2:15 are the model&apos;s weakest spot, so treat these numbers
          loosely.
        </p>
      )}
    </div>
  );
}
