"use client";

import { useMemo, useRef, useState } from "react";
import { signed } from "@/lib/coach-text";
import { clearText, playsOf, whenText, type GameFile, type Play } from "@/lib/games";
import { Pick } from "../coaches/pick";
import { Back, More } from "../page";
import { GameBoard } from "./board";
import { WinLine } from "./line";
import { PlayCard, PlayText } from "./play";

type View = "swings" | "calls" | "all";
const SWINGS = 8;

export function Game({ game }: { game: GameFile }) {
  const plays = useMemo(() => playsOf(game), [game]);
  const swings = useMemo(
    () =>
      plays
        .filter((p) => p.change !== null)
        .sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!))
        .slice(0, SWINGS),
    [plays],
  );
  const calls = useMemo(
    () => plays.filter((p) => p.call).sort((a, b) => b.call!.cost - a.call!.cost),
    [plays],
  );
  // A coach page links to one call.
  const asked = Number(new URLSearchParams(window.location.search).get("call") ?? NaN);
  const [at, setAt] = useState(
    (calls.find((p) => p.call!.id === asked) ?? swings[0] ?? plays[0]!).index,
  );
  const [view, setView] = useState<View>("swings");
  const [shown, setShown] = useState(SWINGS);
  const top = useRef<HTMLDivElement>(null);
  const list: Play[] = { swings, calls, all: plays }[view];
  const [h, a] = game.score;
  const [swing, close] = game.swing;
  const total = swing > 0 ? game.home : game.away;
  return (
    <article>
      <div ref={top} className="full-bleed scroll-mt-0 bg-ink text-chalk md:bg-panel md:text-ink">
        <div className="mx-auto max-w-6xl px-4 max-md:border-t max-md:border-ink-line md:flex md:items-center md:justify-between md:gap-6 md:[--on-ink:var(--body)]">
          <Back href={`/games?season=${game.season}`}>All {game.season} games</Back>
          <div className="pb-3 md:py-3 md:text-right">
            <h1 className="text-xl leading-tight font-bold">
              Final: {game.away} {a}, {game.home} {h}
            </h1>
            <p className="text-sm text-on-ink">
              {whenText(game)}
              {game.neutral ? ", neutral site" : `, at ${game.home}`} · {game.coaches[1]} against{" "}
              {game.coaches[0]}
            </p>
          </div>
        </div>
        <div className="text-chalk md:px-4">
          <GameBoard game={game} play={plays[at]!} />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 md:mt-6 lg:grid-cols-[1.4fr_1fr] lg:items-start">
        <div className="min-w-0">
          <WinLine
            game={game}
            plays={plays}
            marked={view === "calls" ? calls.slice(0, 5) : swings.slice(0, 5)}
            at={at}
            onPick={setAt}
          />
        </div>
        <PlayCard game={game} play={plays[at]!} />
        <section aria-label="Plays" className="border-t pt-6 lg:col-span-2">
          <h2 className="text-section font-semibold text-ink">Who gained from the calls</h2>
          <p className="mt-2 mb-5 max-w-3xl text-pretty">
            {clearText(game)}{" "}
            {Math.abs(close) >= 0.05 &&
              (Math.abs(swing) < 0.05
                ? "Counting the calls it can't be sure of, that evens out."
                : `Counting the calls it can't be sure of, that's ${total} ${Math.abs(swing).toFixed(1)}.`)}
          </p>
          <Pick<View>
            label="Plays"
            value={view}
            options={[
              ["swings", "Biggest swings"],
              ["calls", "Decisions"],
              ["all", "Every play"],
            ]}
            onChange={(v) => {
              setView(v);
              setShown(v === "all" ? 20 : SWINGS);
            }}
          />
          {view === "calls" && (
            <p className="mt-3">Most costly first, by the model&apos;s estimate.</p>
          )}
          <ul className="mt-3">
            {list.slice(0, shown).map((p) => (
              <li key={p.index} className="border-t">
                <button
                  type="button"
                  aria-current={p.index === at}
                  onClick={() => {
                    setAt(p.index);
                    top.current?.scrollIntoView({ block: "start" });
                  }}
                  className={`flex w-full items-start justify-between gap-4 py-3 text-left hover:bg-slot ${p.index === at ? "bg-slot" : ""}`}
                >
                  <span className="min-w-0">
                    <PlayText game={game} play={p} />
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    {view === "calls" ? (
                      <Cost play={p} />
                    ) : (
                      <span className="font-semibold text-ink">
                        {p.change === null
                          ? "–"
                          : `${p.change >= 0 ? game.home : game.away} ${signed(Math.abs(p.change))}`}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <More left={list.length - shown} onMore={() => setShown(shown + 60)} />
        </section>
      </div>
      <p className="mt-8 max-w-3xl text-sm text-muted-foreground">
        Every number comes from models that never saw this game, using that season&apos;s rules.
        Changes are in points of win probability and include luck and the players&apos; work, so a
        big swing isn&apos;t a verdict on the call.
      </p>
    </article>
  );
}

function Cost({ play }: { play: Play }) {
  const { cost, label } = play.call!;
  return (
    <>
      <span className="font-semibold text-ink">{cost < 0.05 ? "0" : `−${cost.toFixed(1)}`}</span>
      <span className="block text-sm text-muted-foreground">
        {label === "clear" ? "Clear" : label === "close" ? "Close" : "Not rated"}
      </span>
    </>
  );
}
