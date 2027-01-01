"use client";
/** The result, takeaway first: who won, how often they'd win, and why, in points. */
import {
  MOVES,
  type GameLog,
  type Side,
  type Why,
  type WinProbability,
} from "@dwl/gameto11-engine";
import { boxScore } from "@/lib/box";
import type { Kit } from "@/lib/colors";
import { MOVE_LABELS, pct } from "@/lib/format";
import { firstBallLine, noEdgeLine, points, takeaway, topFactors } from "@/lib/scorecard";
import { Figure, shape } from "./caricature";
import { Court } from "./court";
import { FinalBoard } from "./final-board";
import { ShareBar } from "./share-bar";
import type { StagePlayer } from "./stage";

/** The two players standing over their sides of the scorecard, drawn to scale. */
function Corners({
  players,
  names,
  wp,
}: {
  players: Record<Side, StagePlayer>;
  names: { a: string; b: string };
  wp: WinProbability;
}) {
  const sa = shape(players.a.body);
  const sb = shape(players.b.body);
  const top = Math.max(sa.H, sb.H) * 1.1;
  const w = Math.max(sa.half, sb.half) * 2 + 10;
  const corner = (s: Side, i: 0 | 1) => {
    const p = players[s];
    const odds = pct(s === "a" ? wp.pA : 1 - wp.pA);
    return (
      <div className="flex min-w-0 flex-col items-center text-center">
        <svg viewBox={`${-w / 2} ${-top} ${w} ${top + 2}`} className="h-36 w-full" aria-hidden>
          <ellipse cx={0} cy={0} rx={w * 0.32} ry={2} fill="var(--line)" />
          <Figure body={p.body} kit={p.kit} number={p.number} look={p.look} mirror={i === 1} />
        </svg>
        <span className="mt-1 max-w-full font-display text-sm leading-tight break-words text-ink">
          {names[s]}
        </span>
        <span
          aria-hidden
          className="mt-1 h-2 w-12 rounded-full border-2 border-ink"
          style={{ background: p.kit.jersey ?? "var(--accent)" }}
        />
        <span className="mt-1 text-xs">Wins {odds} of 100</span>
      </div>
    );
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      {corner("a", 0)}
      {corner("b", 1)}
    </div>
  );
}

/** One edge: a bar that grows from the middle toward the player it favors. */
function Edge({
  label,
  favors,
  value,
  max,
  name,
  color,
}: {
  label: string;
  favors: Side;
  value: number;
  max: number;
  name: string;
  color: string;
}) {
  const width = `${Math.max(6, (value / max) * 100)}%`;
  const num = <span className="font-display tabular-nums text-ink">+{points(value)}</span>;
  const fill = (s: Side) =>
    favors === s && (
      <span
        className={`block h-full border-ink ${s === "a" ? "border-l-2" : "border-r-2"}`}
        style={{ width, background: color }}
      />
    );
  return (
    <li>
      <p className="sr-only">
        {label}: {name} +{points(value)}
      </p>
      <div aria-hidden className="grid grid-cols-[2.5rem_1fr_2.5rem] items-baseline text-sm">
        <span>{favors === "a" && num}</span>
        <span className="text-center font-bold text-ink">{label}</span>
        <span className="text-right">{favors === "b" && num}</span>
      </div>
      <div
        aria-hidden
        className="mt-1 grid h-4 grid-cols-2 overflow-hidden rounded-full border-2 border-ink bg-slot"
      >
        <span className="flex justify-end border-r-2 border-ink">{fill("a")}</span>
        <span className="flex">{fill("b")}</span>
      </div>
    </li>
  );
}

export function ResultView({
  log,
  names,
  kits,
  players,
  wp,
  why,
  onShare,
  shareLabel,
  onRunItBack,
  onNew,
}: {
  log: GameLog;
  names: { a: string; b: string };
  kits: [Kit, Kit];
  players: Record<Side, StagePlayer>;
  wp: WinProbability;
  why: Why;
  onShare: () => void;
  shareLabel: string;
  onRunItBack: () => void;
  onNew: () => void;
}) {
  const t = takeaway(names, log.final, wp, why);
  const factors = topFactors(why);
  const box = boxScore(log);
  const color = (s: Side) => kits[s === "a" ? 0 : 1].jersey ?? "var(--accent)";
  const max = Math.max(1, ...factors.map((f) => f.points));
  const fav: Side = wp.pA >= 0.5 ? "a" : "b";
  const favP = fav === "a" ? wp.pA : 1 - wp.pA;

  return (
    <div className="space-y-4">
      <FinalBoard names={names} score={log.final.score} winner={log.final.winner} kits={kits} />
      <section aria-labelledby="takeaway" className="cel p-4 animate-bounce-in">
        {t.upset && <span className="chip mb-2 bg-hot text-ink">Upset</span>}
        <h2 id="takeaway" className="font-display text-title text-ink">
          {t.headline}
        </h2>
        {t.reason && <p className="mt-2 text-lead font-bold text-ink">{t.reason}</p>}
        <p className="mt-2 text-sm">
          In 10,000 simulated games, {names[fav]} wins {pct(favP)}% (give or take{" "}
          {Math.max(1, Math.round(wp.band * 100))}).
        </p>
      </section>

      <section aria-labelledby="why" className="cel p-4">
        <h2 id="why" className="font-display text-heading text-ink">
          Why: the scorecard
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Each bar grows toward the player with the edge. The number is how much it adds to his
          chance of winning. An 8 means about 8 more wins in every 100 games.
        </p>
        <div className="mt-3">
          <Corners players={players} names={names} wp={wp} />
        </div>
        <ol className="mt-3 space-y-3">
          {factors.map((f) => (
            <Edge
              key={f.group}
              label={f.label}
              favors={f.favors}
              value={f.points}
              max={max}
              name={names[f.favors]}
              color={color(f.favors)}
            />
          ))}
          {!factors.length && <li className="text-sm">{noEdgeLine(wp)}</li>}
        </ol>
        {Math.abs(why.leftover) >= 0.05 && (
          <p className="mt-3 text-xs text-muted-foreground">
            {why.leftover < 0
              ? `The edges overlap: added up one at a time, they come to ${points(-why.leftover * 100)} points more than all of them together.`
              : `The edges compound: all together, they're worth ${points(why.leftover * 100)} points more than added up one at a time.`}
          </p>
        )}
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          <li>{firstBallLine(wp)}</li>
          <li>
            Average final: {names.a} {wp.avgScore[0].toFixed(1)}, {names.b}{" "}
            {wp.avgScore[1].toFixed(1)}.
          </li>
        </ul>
      </section>

      <section aria-labelledby="chart" className="cel p-4">
        <h2 id="chart" className="font-display text-heading text-ink">
          This game&apos;s shots
        </h2>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <Court
            label="Shot chart. The table lists the same shots."
            className="w-full rounded-xl border-2 border-ink"
          >
            {box.shots.map((s, k) => {
              const c = color(s.side);
              const y = Math.max(s.y, 0.8);
              return s.made ? (
                <circle
                  key={k}
                  cx={s.x}
                  cy={y}
                  r={0.9}
                  fill={c}
                  stroke="var(--ink)"
                  strokeWidth={0.3}
                />
              ) : (
                <g key={k} stroke={c} strokeWidth={0.55} strokeLinecap="round">
                  <line x1={s.x - 0.7} y1={y - 0.7} x2={s.x + 0.7} y2={y + 0.7} />
                  <line x1={s.x - 0.7} y1={y + 0.7} x2={s.x + 0.7} y2={y - 0.7} />
                </g>
              );
            })}
          </Court>
          <div>
            <p className="text-xs text-muted-foreground">Dots are makes, crosses are misses.</p>
            <table className="mt-1 w-full text-sm">
              <caption className="sr-only">Box score: made and tried by move</caption>
              <thead>
                <tr className="border-b-2 border-ink text-left">
                  <th scope="col" className="py-1 font-bold">
                    Move
                  </th>
                  <th scope="col" className="py-1 pl-3 text-right font-bold">
                    {names.a}
                  </th>
                  <th scope="col" className="py-1 pl-3 text-right font-bold">
                    {names.b}
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {MOVES.filter((m) => box.a.byMove[m].tried + box.b.byMove[m].tried > 0).map((m) => (
                  <tr key={m} className="border-b border-line">
                    <th scope="row" className="py-1 text-left font-normal">
                      {MOVE_LABELS[m]}
                    </th>
                    <td className="py-1 text-right">
                      {box.a.byMove[m].made}–{box.a.byMove[m].tried}
                    </td>
                    <td className="py-1 text-right">
                      {box.b.byMove[m].made}–{box.b.byMove[m].tried}
                    </td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <th scope="row" className="py-1 text-left">
                    Points
                  </th>
                  <td className="py-1 text-right">{box.a.pts}</td>
                  <td className="py-1 text-right">{box.b.pts}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-1 text-left font-normal">
                    Blocks · steals · off. rebounds
                  </th>
                  <td className="py-1 text-right">
                    {box.a.blocks} · {box.a.steals} · {box.a.offReb}
                  </td>
                  <td className="py-1 text-right">
                    {box.b.blocks} · {box.b.steals} · {box.b.offReb}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onRunItBack} className="btn-big">
          Run it back
        </button>
        <button type="button" onClick={onNew} className="btn-ghost self-center">
          New matchup
        </button>
      </div>
      <ShareBar
        text={`${t.headline} Who you got? Pick any two players:`}
        onMore={onShare}
        moreLabel={shareLabel}
      />
    </div>
  );
}
