import type { GameFile, Play } from "@/lib/games";
import { downText } from "@/lib/games";
import { colors, league } from "@/lib/league";
import { Football, StillField } from "../field";

const pickOf = (code: string) => ({ code, year: league.season });

function Team(p: { code: string; score: number; left: number; ball: boolean; away?: boolean }) {
  const row = p.away ? "" : "flex-row-reverse";
  return (
    <div className={`flex h-19 items-stretch md:h-20 ${row}`}>
      <span className="sr-only">
        {p.code} {p.score}, {p.left} timeout{p.left === 1 ? "" : "s"} left
        {p.ball && ", with the ball"}
      </span>
      <span
        aria-hidden
        style={colors(pickOf(p.code))}
        className="team-block flex min-w-0 grow flex-col items-center justify-center gap-1.5"
      >
        <span className={`flex items-center gap-1.5 lg:gap-2.5 ${row}`}>
          {p.ball && <Football className="w-5 max-[359px]:hidden lg:w-7" />}
          <span className="text-xl leading-none font-bold md:text-3xl">{p.code}</span>
        </span>
        <span className="flex gap-1">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={`h-1.25 w-3 md:w-4 ${i < p.left ? "bg-chalk" : "bg-chalk/30"}`}
            />
          ))}
        </span>
      </span>
      <span
        aria-hidden
        className="grid w-15 shrink-0 place-items-center text-[2.375rem] leading-none font-bold tabular-nums max-[359px]:w-12 max-[359px]:text-3xl md:w-24 md:text-5xl"
      >
        {p.score}
      </span>
    </div>
  );
}

/** The game before one of its plays, on the same board and field as the call page. */
export function GameBoard({ game, play }: { game: GameFile; play: Play }) {
  const us = play.homeBall ? game.home : game.away;
  const them = play.homeBall ? game.away : game.home;
  const kickoff = play.down === 0;
  // On a kickoff `us` is receiving, and the line is where the other side kicks from.
  const ball = kickoff ? play.line : 100 - play.line;
  const downs = play.down >= 1 && play.down <= 4;
  const [left, right] = kickoff ? [them, us] : [us, them];
  const what = downText(play).replace("the opponent's", them).replace("their own", us);
  const doing = (
    <>
      <strong className="font-bold text-chalk">
        {kickoff ? `${them} kicks off` : `${us} ball`}
      </strong>
      {!kickoff && (downs ? `, ${what}` : ", after a touchdown")}
    </>
  );
  return (
    <div className="mx-auto max-w-6xl">
      <div className="grid grid-cols-[minmax(0,1fr)_5.75rem_minmax(0,1fr)] border-y border-b-4 border-ink-line border-b-ink bg-ink max-[359px]:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)] md:mx-auto md:w-fit md:grid-cols-[12rem_17rem_12rem] md:border-0 lg:grid-cols-[14rem_19rem_14rem]">
        <Team
          away
          code={game.away}
          score={play.score[1]}
          left={play.timeouts[1]}
          ball={!kickoff && !play.homeBall}
        />
        <div className="grid content-center border-x border-ink-line text-center">
          <span className="text-2xl leading-none font-bold tabular-nums md:text-3xl">
            {Math.floor(play.clock / 60)}:{String(play.clock % 60).padStart(2, "0")}
          </span>
          <span className="mt-1.5 text-[0.9375rem] leading-none text-on-ink md:max-lg:text-sm">
            {play.quarter > 4 ? "OT" : `Q${play.quarter}`}
            <span className="max-md:hidden"> · {doing}</span>
          </span>
        </div>
        <Team
          code={game.home}
          score={play.score[0]}
          left={play.timeouts[0]}
          ball={!kickoff && play.homeBall}
        />
      </div>
      <StillField
        left={pickOf(left)}
        right={pickOf(right)}
        ball={ball}
        first={downs ? Math.min(ball + play.toGo, 100) : undefined}
      />
      <p className="flex min-h-12 items-center px-4 text-on-ink md:hidden">
        <span>{doing}</span>
      </p>
    </div>
  );
}
