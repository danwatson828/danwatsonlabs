/** Tale of the tape: both players drawn to the same scale, measurements underneath. */
import type { AnimationEvent } from "react";
import type { MentalField } from "@dwl/gameto11-engine";
import type { Kit } from "@/lib/colors";
import type { Look } from "@/lib/looks";
import { feetInches } from "@/lib/format";
import { isEstimate, type Pick } from "@/lib/pick";
import { skill, SKILLS } from "@/lib/skills";
import { shape, Figure } from "./caricature";

type Row = {
  label: string;
  get: (p: Pick) => { v: number; src: string };
  show: (v: number) => string;
};

const score = (v: number) => String(Math.round(v));

/**
 * Some players can't be measured. Their numbers show as a shimmering question mark: nobody
 * knows, and the game will find out.
 */
const mystery = (p: Pick) => p.profile.skillBoost !== undefined;

/** How long each row of the tape takes to come up when it's revealed one at a time. */
export const ROW_MS = 230;

const BODY: Row[] = [
  { label: "Height", get: (p) => p.profile.body.heightIn, show: feetInches },
  { label: "Weight", get: (p) => p.profile.body.weightLb, show: (v) => `${Math.round(v)} lb` },
  { label: "Wingspan", get: (p) => p.profile.body.wingspanIn, show: feetInches },
  { label: "Standing reach", get: (p) => p.profile.body.standingReachIn, show: feetInches },
  { label: "Speed", get: (p) => p.profile.body.firstStep, show: score },
  { label: "Agility", get: (p) => p.profile.body.lateralQuickness, show: score },
  { label: "Bounce", get: (p) => p.profile.body.vertical, show: score },
  { label: "Strength", get: (p) => p.profile.body.strength, show: score },
  { label: "Handle", get: (p) => p.profile.body.handle, show: score },
];

/** Game skills from box scores, as a percentile of the player&apos;s own era. */
const GAME: Row[] = SKILLS.map((s) => ({ label: s.label, get: (p) => skill(p, s), show: score }));

/**
 * What box scores can't see (ADR-013): judged from each player's career and what's been written
 * about him. A player nobody rated plays as a typical one, 50, and shows as an estimate.
 */
const mind =
  (k: MentalField) =>
  (p: Pick): { v: number; src: string } =>
    p.profile.mental ? { v: p.profile.mental[k], src: "curated" } : { v: 50, src: "default" };

const INTANGIBLES: Row[] = [
  { label: "Competitiveness", get: mind("competitiveness"), show: score },
  { label: "Clutch", get: mind("clutch"), show: score },
  { label: "Aura", get: mind("aura"), show: score },
];

const GROUPS: { title: string; rows: Row[]; notes?: boolean }[] = [
  { title: "Body", rows: BODY },
  { title: "Game skills", rows: GAME },
  { title: "Intangibles", rows: INTANGIBLES, notes: true },
];

/** A number nobody can measure: a lucky shamrock that sways, in place of the number. */
function Shamrock() {
  return (
    <svg viewBox="-9 -9 18 19" role="img" aria-label="Nobody knows" className="shamrock">
      <title>Nobody knows</title>
      <path
        d="M 0 2 Q 1 6 3.5 9"
        fill="none"
        stroke="var(--ink)"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      {[0, 120, 240].map((deg) => (
        <path
          key={deg}
          transform={`rotate(${deg})`}
          d="M 0 0 C -1 -1.5 -5.6 -2.6 -5.2 -6 C -4.9 -8.4 -1.6 -8.6 0 -6.2 C 1.6 -8.6 4.9 -8.4 5.2 -6 C 5.6 -2.6 1 -1.5 0 0 Z"
          fill="var(--win)"
          stroke="var(--ink)"
          strokeWidth={0.9}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

function Value({
  v,
  src,
  show,
  edge,
  align,
  unknown,
}: {
  v: number;
  src: string;
  show: (v: number) => string;
  edge: boolean;
  align: "left" | "right";
  unknown: boolean;
}) {
  if (unknown) return <Shamrock />;
  return (
    <span
      className={`tabular-nums ${align === "right" ? "text-right" : "text-left"} ${edge ? "font-extrabold text-ink" : "text-body"}`}
    >
      {edge && align === "left" && (
        <span aria-hidden className="mr-1 text-win">
          ◀
        </span>
      )}
      {show(v)}
      {isEstimate(src) && (
        <abbr
          title="Estimated"
          className="ml-0.5 align-super text-[0.65em] font-bold text-subtle no-underline"
        >
          est.
        </abbr>
      )}
      {edge && align === "right" && (
        <span aria-hidden className="ml-1 text-win">
          ▶
        </span>
      )}
    </span>
  );
}

export function TaleOfTape({
  a,
  b,
  kits,
  names,
  looks,
  reveal,
  onRevealed,
}: {
  a: Pick;
  b: Pick;
  kits: [Kit, Kit];
  names: { a: string; b: string };
  looks: [Look, Look];
  /**
   * For the intro: rows wait hidden (false), then come up one at a time (true), and the page
   * follows them down. Left out, the whole tape shows at once.
   */
  reveal?: boolean;
  /** Called once the last row is up. */
  onRevealed?: () => void;
}) {
  const ua = mystery(a);
  const ub = mystery(b);
  // Each row of the table, headers included, in order: the nth comes up n steps in.
  let n = 0;
  const notes = [a, b].filter((p) => p.profile.mental?.note);
  const last =
    GROUPS.reduce((k, g) => k + g.rows.length + 1 + (g.notes && notes.length ? 1 : 0), 0) - 1;
  const row = (base: string) => {
    const i = n++;
    if (reveal === undefined) return { className: base };
    if (!reveal) return { className: `${base} opacity-0` };
    // Only the row's own animation counts: the question marks inside it shimmer too.
    const own = (e: AnimationEvent<HTMLTableRowElement>) => e.target === e.currentTarget;
    return {
      className: `${base} tape-row`,
      style: { animationDelay: `${i * ROW_MS}ms` },
      onAnimationStart: (e: AnimationEvent<HTMLTableRowElement>) => {
        if (own(e)) e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" });
      },
      onAnimationEnd: (e: AnimationEvent<HTMLTableRowElement>) => {
        if (own(e) && i === last) onRevealed?.();
      },
    };
  };
  const sa = shape({
    heightIn: a.profile.body.heightIn.v,
    weightLb: a.profile.body.weightLb.v,
    wingspanIn: a.profile.body.wingspanIn.v,
  });
  const sb = shape({
    heightIn: b.profile.body.heightIn.v,
    weightLb: b.profile.body.weightLb.v,
    wingspanIn: b.profile.body.wingspanIn.v,
  });
  const top = Math.max(sa.H, sb.H, 84) + 6;
  const gap = 8;
  const ax = -(sa.half + gap / 2);
  const bx = sb.half + gap / 2;
  const left = ax - sa.half - 16;
  const right = bx + sb.half + 4;
  const ticks = [60, 72, 84].filter((t) => t < top);
  return (
    <section aria-labelledby="tape" className="cel overflow-hidden">
      <h2
        id="tape"
        className="bg-board px-4 py-2 text-center font-display text-heading tracking-wide text-board-text"
      >
        Tale of the tape
      </h2>
      <svg
        viewBox={`${left} ${-top} ${right - left} ${top + 3}`}
        className="mx-auto block h-64 w-full max-w-md sm:h-80"
        role="img"
        aria-label={`${a.profile.name}${ua ? "" : `, ${feetInches(sa.H)}`}, and ${b.profile.name}${ub ? "" : `, ${feetInches(sb.H)}`}, drawn to scale.`}
      >
        <rect x={left} y={-0.5} width={right - left} height={4} fill="var(--court-wood)" />
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={left + 10}
              x2={right}
              y1={-t}
              y2={-t}
              stroke="var(--line)"
              strokeDasharray="2 2"
              strokeWidth={0.4}
            />
            <text
              x={left + 1}
              y={-t + 1.5}
              fontSize={4.2}
              fill="var(--muted-text)"
              fontWeight={700}
            >
              {t / 12}&apos;
            </text>
          </g>
        ))}
        <g transform={`translate(${ax} 0)`}>
          <g
            className="animate-bounce-in"
            style={{ transformBox: "fill-box", transformOrigin: "center bottom" }}
          >
            <Figure
              body={{
                heightIn: sa.H,
                weightLb: a.profile.body.weightLb.v,
                wingspanIn: a.profile.body.wingspanIn.v,
              }}
              kit={kits[0]}
              number={a.profile.jerseyNumber?.v ?? null}
              look={looks[0]}
            />
          </g>
        </g>
        <g transform={`translate(${bx} 0)`}>
          <g
            className="animate-bounce-in"
            style={{
              transformBox: "fill-box",
              transformOrigin: "center bottom",
              animationDelay: "120ms",
            }}
          >
            <Figure
              body={{
                heightIn: sb.H,
                weightLb: b.profile.body.weightLb.v,
                wingspanIn: b.profile.body.wingspanIn.v,
              }}
              kit={kits[1]}
              number={b.profile.jerseyNumber?.v ?? null}
              look={looks[1]}
              mirror
            />
          </g>
        </g>
      </svg>
      <table className="w-full border-t-2 border-ink text-sm">
        <caption className="sr-only">
          Body measurements, athletic ratings from 0 to 100 on one all-time scale, game skills as a
          percentile of the player&apos;s own era, and intangibles from 0 to 100.
        </caption>
        <thead>
          <tr className="font-display text-label tracking-wide text-ink">
            <th scope="col" className="px-3 pt-2 text-left font-normal">
              {names.a}
            </th>
            <th scope="col" className="sr-only">
              Measure
            </th>
            <th scope="col" className="px-3 pt-2 text-right font-normal">
              {names.b}
            </th>
          </tr>
        </thead>
        {GROUPS.map((g) => (
          <tbody key={g.title}>
            <tr {...row("border-t-2 border-ink bg-board")}>
              <th
                scope="colgroup"
                colSpan={3}
                className="px-3 py-1 text-center font-display text-label font-normal tracking-wide text-board-text"
              >
                {g.title}
              </th>
            </tr>
            {g.rows.map((r) => {
              const va = r.get(a);
              const vb = r.get(b);
              // Against a question mark, nobody has the edge.
              const same = ua || ub || r.show(va.v) === r.show(vb.v);
              return (
                <tr key={r.label} {...row("border-t border-line")}>
                  <td className="px-3 py-1.5">
                    <Value
                      {...va}
                      show={r.show}
                      edge={!same && va.v > vb.v}
                      align="left"
                      unknown={ua}
                    />
                  </td>
                  <th
                    scope="row"
                    className="px-1 py-1.5 text-center text-label font-bold uppercase text-muted-foreground"
                  >
                    {r.label}
                  </th>
                  <td className="px-3 py-1.5 text-right">
                    <Value
                      {...vb}
                      show={r.show}
                      edge={!same && vb.v > va.v}
                      align="right"
                      unknown={ub}
                    />
                  </td>
                </tr>
              );
            })}
            {g.notes && notes.length > 0 && (
              <tr {...row("border-t border-line")}>
                <td colSpan={3} className="space-y-1 px-3 py-2 text-xs text-body">
                  {[a, b].map((p, i) =>
                    p.profile.mental?.note ? (
                      <p key={i}>
                        <span className="font-bold text-ink">{i === 0 ? names.a : names.b}:</span>{" "}
                        {p.profile.mental.note}
                      </p>
                    ) : null,
                  )}
                </td>
              </tr>
            )}
          </tbody>
        ))}
      </table>
      <p className="border-t border-line px-3 py-2 text-xs text-muted-foreground">
        Speed, agility, bounce, strength and handle: 0 to 100 on one all-time scale, scouted for
        featured players and estimated from size and stats for the rest. Game skills come from box
        scores, as a percentile of players in his own seasons: 50 is average. Intangibles: 0 to 100,
        judged from his career and what&apos;s been written about him, where 50 is a typical player;
        they count when he&apos;s behind and when the game is on the line. Bigger isn&apos;t always
        better: the game decides.
      </p>
    </section>
  );
}
