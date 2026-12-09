"use client";
/** The result, takeaway first: who won, how often they'd win, and why, in points. */
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";
import {
  MOVES,
  type DataRange,
  type GameLog,
  type Side,
  type Why,
  type WinProbability,
} from "@dwl/gameto11-engine";
import { boxScore } from "@/lib/box";
import type { Kit } from "@/lib/colors";
import { CONFIDENCE_LABEL } from "@/lib/data-note";
import { MOVE_LABELS, pct } from "@/lib/format";
import {
  firstBallLine,
  points,
  rangeLine,
  scalabrineSplit,
  takeaway,
  topFactors,
} from "@/lib/scorecard";
import { Court } from "./court";

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <span
      aria-hidden
      className="block h-3 overflow-hidden rounded-full border-2 border-ink bg-slot"
    >
      <span
        className="block h-full"
        style={{ width: `${Math.max(4, (value / max) * 100)}%`, background: color }}
      />
    </span>
  );
}

export function ResultView({
  log,
  names,
  kits,
  wp,
  why,
  range,
  confidence,
  notes,
  onShare,
  shareLabel,
  onRunItBack,
  onNew,
}: {
  log: GameLog;
  names: { a: string; b: string };
  kits: [Kit, Kit];
  wp: WinProbability;
  why: Why;
  range: DataRange;
  confidence: "solid" | "some-gaps" | "thin";
  notes: string[];
  onShare: () => void;
  shareLabel: string;
  onRunItBack: () => void;
  onNew: () => void;
}) {
  const t = takeaway(names, log.final, wp, why);
  const factors = topFactors(why);
  const split = scalabrineSplit(why);
  const box = boxScore(log);
  const color = (s: Side) => kits[s === "a" ? 0 : 1].jersey ?? "var(--accent)";
  const max = Math.max(1, ...factors.map((f) => f.points));
  const fav: Side = wp.pA >= 0.5 ? "a" : "b";
  const favP = fav === "a" ? wp.pA : 1 - wp.pA;

  return (
    <div className="space-y-4">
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
          Each edge in points of win probability: how much the odds move when both players are given
          the same value for it.
        </p>
        {split && (
          <p className="mt-3 rounded-xl border-2 border-ink bg-pop p-3 font-bold text-ink">
            The Scalabrine factor: {names[split.factor.favors]} +{points(split.factor.points)}.
            Everything else: {names[split.rest.favors]} +{points(split.rest.points)}.
          </p>
        )}
        <ol className="mt-3 space-y-3">
          {factors.map((f) => (
            <li key={f.group}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-bold text-ink">{f.label}</span>
                <span className="font-display tabular-nums text-ink">
                  {names[f.favors]} +{points(f.points)}
                </span>
              </div>
              <Bar value={f.points} max={max} color={color(f.favors)} />
            </li>
          ))}
          {!factors.length && (
            <li className="text-sm">No single edge matters much. It comes down to the bounces.</li>
          )}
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
          <li>{rangeLine(names, wp, range)}</li>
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
                  <th scope="col" className="py-1 text-right font-bold">
                    {names.a}
                  </th>
                  <th scope="col" className="py-1 text-right font-bold">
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

      <section aria-labelledby="data" className="cel p-4">
        <h2
          id="data"
          className="flex flex-wrap items-center gap-2 font-display text-heading text-ink"
        >
          How sure is this?
          <span
            className={`chip ${confidence === "solid" ? "bg-accent-soft" : confidence === "thin" ? "bg-low-soft" : "bg-slot"} font-sans text-ink`}
          >
            {CONFIDENCE_LABEL[confidence]}
          </span>
        </h2>
        {notes.length ? (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm">
            {confidence === "solid"
              ? "Both players' box scores are complete for these seasons."
              : "The box scores are complete for these seasons. A few ratings, like shot creation and standing reach, are estimated from related stats, so they carry more uncertainty: that's what the range above is for."}
          </p>
        )}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-bold text-accent">How this works</summary>
          <div className="mt-2 space-y-2">
            <p>
              Each player&apos;s skills are measured against the players of their own seasons, so a
              1962 center and a 2016 guard are both rated against their peers. Bodies aren&apos;t
              adjusted: inches are inches.
            </p>
            <p>
              Every possession rolls for a turnover, a move, how open the shot is, a block, the make
              and the rebound. The game you watched is one of those games; the odds come from 10,000
              more. The scorecard reruns them with one edge evened out at a time.
            </p>
            <CaseStudyLink slug="gameto11" />
          </div>
        </details>
      </section>

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onRunItBack} className="btn-big">
          Run it back
        </button>
        <button type="button" onClick={onShare} className="btn-big bg-pop">
          {shareLabel}
        </button>
        <button type="button" onClick={onNew} className="btn-ghost self-center">
          New matchup
        </button>
      </div>
    </div>
  );
}
