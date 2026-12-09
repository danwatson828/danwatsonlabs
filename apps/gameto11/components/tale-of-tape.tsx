/** Tale of the tape: both players drawn to the same scale, measurements underneath. */
import type { BodyField } from "@dwl/gameto11-engine";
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

/** The rating the card shows: the profile's own, unless the export gives the card another. */
const onCard = (p: Pick, f: BodyField) => p.profile.onCard?.[f] ?? p.profile.body[f];

const BODY: Row[] = [
  { label: "Height", get: (p) => p.profile.body.heightIn, show: feetInches },
  { label: "Weight", get: (p) => p.profile.body.weightLb, show: (v) => `${Math.round(v)} lb` },
  { label: "Wingspan", get: (p) => p.profile.body.wingspanIn, show: feetInches },
  { label: "Standing reach", get: (p) => p.profile.body.standingReachIn, show: feetInches },
  { label: "Speed", get: (p) => onCard(p, "firstStep"), show: score },
  { label: "Agility", get: (p) => onCard(p, "lateralQuickness"), show: score },
  { label: "Bounce", get: (p) => onCard(p, "vertical"), show: score },
  { label: "Strength", get: (p) => onCard(p, "strength"), show: score },
  { label: "Handle", get: (p) => onCard(p, "handle"), show: score },
];

/** Game skills from box scores, as a percentile of the player&apos;s own era. */
const GAME: Row[] = SKILLS.map((s) => ({ label: s.label, get: (p) => skill(p, s), show: score }));

const GROUPS: { title: string; rows: Row[] }[] = [
  { title: "Body", rows: BODY },
  { title: "Game · vs. his era", rows: GAME },
];

function Value({
  v,
  src,
  show,
  edge,
  align,
}: {
  v: number;
  src: string;
  show: (v: number) => string;
  edge: boolean;
  align: "left" | "right";
}) {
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
}: {
  a: Pick;
  b: Pick;
  kits: [Kit, Kit];
  names: { a: string; b: string };
  looks: [Look, Look];
}) {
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
        aria-label={`${a.profile.name}, ${feetInches(sa.H)}, and ${b.profile.name}, ${feetInches(sb.H)}, drawn to scale.`}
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
          Body measurements, athletic ratings from 0 to 100 on one all-time scale, and game skills
          as a percentile of the player&apos;s own era.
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
            <tr className="border-t-2 border-ink bg-board">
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
              const same = r.show(va.v) === r.show(vb.v);
              return (
                <tr key={r.label} className="border-t border-line">
                  <td className="px-3 py-1.5">
                    <Value {...va} show={r.show} edge={!same && va.v > vb.v} align="left" />
                  </td>
                  <th
                    scope="row"
                    className="px-1 py-1.5 text-center text-label font-bold uppercase text-muted-foreground"
                  >
                    {r.label}
                  </th>
                  <td className="px-3 py-1.5 text-right">
                    <Value {...vb} show={r.show} edge={!same && vb.v > va.v} align="right" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
      <p className="border-t border-line px-3 py-2 text-xs text-muted-foreground">
        Speed, agility, bounce, strength and handle: 0 to 100 on one all-time scale, scouted for
        featured players and estimated from size and stats for the rest. Game skills come from box
        scores, as a percentile of players in his own seasons: 50 is average. Bigger isn&apos;t
        always better: the game decides.
      </p>
    </section>
  );
}
