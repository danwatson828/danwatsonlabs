"use client";

import { useMemo, useRef, useState } from "react";
import { signed } from "@/lib/coach-text";
import { clearSwing, playsOf, type GameFile, type Play } from "@/lib/games";
import { Pick } from "../coaches/pick";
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
  const clear = clearSwing(game);
  const ahead = clear > 0 ? game.home : game.away;
  const total = swing > 0 ? game.home : game.away;
  return (
    <article>
      <h1 className="font-display text-verdict font-bold text-ink">
        {game.away} {a}, {game.home} {h}
      </h1>
      <p className="text-muted-foreground">
        {game.season} {game.playoffs ? "playoffs" : `week ${game.week}`}
        {game.neutral ? ", neutral site" : `, at ${game.home}`} · {game.coaches[1]} against{" "}
        {game.coaches[0]}
      </p>
      <p className="mt-3 max-w-2xl text-lg text-pretty text-ink">
        {Math.abs(clear) < 0.05
          ? "On clear calls, the model estimates neither side gained on the other."
          : `On clear calls, the model estimates ${ahead} gained ${Math.abs(clear).toFixed(1)} points of win probability on the other side.`}{" "}
        {Math.abs(close) >= 0.05 &&
          (Math.abs(swing) < 0.05
            ? "Counting the calls it can't be sure of, that evens out."
            : `Counting the calls it can't be sure of, that's ${total} ${Math.abs(swing).toFixed(1)}.`)}
      </p>
      <div className="mt-6 grid gap-x-8 gap-y-6 lg:grid-cols-[1.6fr_1fr] lg:items-start">
        <div ref={top} className="scroll-mt-4">
          <WinLine
            game={game}
            plays={plays}
            marked={view === "calls" ? calls.slice(0, 5) : swings.slice(0, 5)}
            at={at}
            onPick={setAt}
          />
        </div>
        <PlayCard game={game} play={plays[at]!} />
        <section aria-label="Plays" className="lg:col-span-2">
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
          {list.length > shown && (
            <button
              type="button"
              onClick={() => setShown(shown + 60)}
              className="mt-4 min-h-11 w-full rounded-lg bg-slot font-semibold text-ink hover:bg-slot-stripe"
            >
              Show more ({list.length - shown} left)
            </button>
          )}
        </section>
      </div>
      <p className="mt-8 max-w-2xl text-sm text-muted-foreground">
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
