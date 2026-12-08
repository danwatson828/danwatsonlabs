"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type PointerEvent } from "react";
import {
  EXPLORE_METRICS,
  exploreMetric,
  quantile,
  showExplore,
  spearman,
  strength,
  ticks,
} from "@/lib/explore";
import { twoPlaces } from "@/lib/sources";
import { useWidth } from "./use-width";

export interface ExploreData {
  year: number;
  ids: string[];
  names: string[];
  states: string[][];
  tracks: string[];
  values: Record<string, (number | null)[]>;
}

interface Chosen {
  x: string;
  y: string;
  state: string;
  track: string;
  id: string;
}

const HEIGHT = 420;
const PAD = { left: 64, right: 16, top: 16, bottom: 48 };
const SELECT =
  "mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm text-body focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** Starting points for a reader who doesn't know where to look. */
const IDEAS: { label: string; x: string; y: string }[] = [
  { label: "Hospital stays and savings", x: "admissions", y: "savings_rate" },
  { label: "Nursing facilities and savings", x: "snf_discharges", y: "savings_rate" },
  { label: "Sicker patients, more spending", x: "risk_score", y: "spend_per_person" },
  { label: "Dual eligible and the ER", x: "share_dual", y: "ed_not_admitted" },
  { label: "Doctor workload and the ER", x: "network_people_per_pcp", y: "ed_not_admitted" },
  { label: "Quality and savings", x: "quality_score", y: "savings_rate" },
  { label: "A generous target and savings", x: "target_per_expected", y: "savings_rate" },
  { label: "Spending for their risk and savings", x: "spend_per_expected", y: "savings_rate" },
  { label: "Adjustment and savings", x: "adjustment_points", y: "savings_rate" },
];

const trackLabel = (t: string) => t.replace("_", " ");

export function Explorer({ data, initial }: { data: ExploreData; initial: Chosen }) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Chosen>(initial);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const update = (patch: Partial<Chosen>) => {
    const next = { ...chosen, ...patch };
    setChosen(next);
    const q = new URLSearchParams({ year: String(data.year), x: next.x, y: next.y });
    if (next.state) q.set("state", next.state);
    if (next.track) q.set("track", next.track);
    if (next.id) q.set("id", next.id);
    router.replace(`/explore?${q}`, { scroll: false });
  };

  const xm = exploreMetric(chosen.x) ?? EXPLORE_METRICS[0]!;
  const ym = exploreMetric(chosen.y) ?? EXPLORE_METRICS[1]!;
  const states = useMemo(() => [...new Set(data.states.flat())].sort(), [data.states]);
  const tracks = useMemo(() => [...new Set(data.tracks)].sort(), [data.tracks]);
  const groups = useMemo(() => [...new Set(EXPLORE_METRICS.map((m) => m.group))], []);

  const points = useMemo(() => {
    const xs = data.values[xm.key] ?? [];
    const ys = data.values[ym.key] ?? [];
    const out: { i: number; x: number; y: number }[] = [];
    data.ids.forEach((_, i) => {
      if (chosen.state && !data.states[i]!.includes(chosen.state)) return;
      if (chosen.track && data.tracks[i] !== chosen.track) return;
      const x = xs[i];
      const y = ys[i];
      if (x == null || y == null) return;
      out.push({ i, x, y });
    });
    return out;
  }, [data, xm.key, ym.key, chosen.state, chosen.track]);

  const stats = useMemo(() => {
    if (points.length < 3) return null;
    const sx = points.map((p) => p.x).sort((a, b) => a - b);
    const sy = points.map((p) => p.y).sort((a, b) => a - b);
    return {
      rho: spearman(
        points.map((p) => p.x),
        points.map((p) => p.y),
      ),
      mx: quantile(sx, 0.5),
      my: quantile(sy, 0.5),
      // The middle 98% sets the axes; the rest sit at the edge, so one outlier can't flatten the rest.
      x: [quantile(sx, 0.01), quantile(sx, 0.99)] as const,
      y: [quantile(sy, 0.01), quantile(sy, 0.99)] as const,
    };
  }, [points]);

  const me = chosen.id ? data.ids.indexOf(chosen.id) : -1;
  const mine = me >= 0 ? points.find((p) => p.i === me) : undefined;

  const plot = useMemo(() => {
    if (!stats) return null;
    const pad = (lo: number, hi: number) => {
      const d = (hi - lo || Math.abs(hi) || 1) * 0.04;
      return [lo - d, hi + d] as const;
    };
    const [x0, x1] = pad(...stats.x);
    const [y0, y1] = pad(...stats.y);
    const sx = (v: number) =>
      PAD.left +
      ((Math.min(Math.max(v, x0), x1) - x0) / (x1 - x0)) * (width - PAD.left - PAD.right);
    const sy = (v: number) =>
      PAD.top +
      ((y1 - Math.min(Math.max(v, y0), y1)) / (y1 - y0)) * (HEIGHT - PAD.top - PAD.bottom);
    const edge = points.filter((p) => p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1).length;
    return { sx, sy, xt: ticks(x0, x1, width < 500 ? 3 : 5), yt: ticks(y0, y1, 5), edge };
  }, [stats, points, width]);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!plot) return;
    const box = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - box.left;
    const my = e.clientY - box.top;
    let best: number | null = null;
    let dist = 18 ** 2;
    for (const p of points) {
      const d = (plot.sx(p.x) - mx) ** 2 + (plot.sy(p.y) - my) ** 2;
      if (d < dist) {
        dist = d;
        best = p.i;
      }
    }
    setHover(best);
  };

  const shown = hover !== null ? points.find((p) => p.i === hover) : mine;
  const sorted = useMemo(() => [...points].sort((a, b) => b.y - a.y), [points]);

  return (
    <div className="space-y-6">
      <div
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
        aria-label="Ideas to start with"
      >
        {IDEAS.map((idea) => (
          <button
            key={idea.label}
            type="button"
            onClick={() => update({ x: idea.x, y: idea.y })}
            aria-pressed={chosen.x === idea.x && chosen.y === idea.y}
            className="shrink-0 rounded-full border px-3 py-1 text-sm text-subtle hover:bg-accent-soft hover:text-ink aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-ink"
          >
            {idea.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(
          [
            ["y", "Up the side", ym.key],
            ["x", "Along the bottom", xm.key],
          ] as const
        ).map(([axis, label, value]) => (
          <label key={axis} className="col-span-2 text-sm text-subtle sm:col-span-1">
            {label}
            <select
              value={value}
              onChange={(e) => update({ [axis]: e.target.value })}
              className={SELECT}
            >
              {groups.map((g) => (
                <optgroup key={g} label={g}>
                  {EXPLORE_METRICS.filter((m) => m.group === g).map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        ))}
        <label className="text-sm text-subtle">
          State served
          <select
            value={chosen.state}
            onChange={(e) => update({ state: e.target.value })}
            className={SELECT}
          >
            <option value="">All states</option>
            {states.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="text-sm text-subtle">
          Track
          <select
            value={chosen.track}
            onChange={(e) => update({ track: e.target.value })}
            className={SELECT}
          >
            <option value="">All tracks</option>
            {tracks.map((t) => (
              <option key={t} value={t}>
                {trackLabel(t)}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 text-sm text-subtle sm:col-span-1">
          Mark one ACO
          <select
            value={chosen.id}
            onChange={(e) => update({ id: e.target.value })}
            className={SELECT}
          >
            <option value="">None</option>
            {data.ids
              .map((id, i) => [id, data.names[i]!] as const)
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
        </label>
      </div>

      <p className="text-lead text-ink" aria-live="polite">
        {stats && stats.rho !== null ? (
          <>
            {strength(stats.rho)} across {points.length} ACOs (rank correlation{" "}
            {twoPlaces(stats.rho)}).{" "}
            <span className="text-subtle">
              A link between ACOs, not proof that one causes the other.
            </span>
          </>
        ) : (
          "Too few ACOs have both figures to compare."
        )}
      </p>

      <div ref={ref} className="overflow-x-clip rounded-card border bg-background p-2">
        {plot && stats ? (
          <svg
            width={width - 16}
            height={HEIGHT}
            role="img"
            aria-label={`${ym.label} against ${xm.label}, ${points.length} ACOs, PY${data.year}`}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            onClick={() => hover !== null && router.push(`/aco/${data.ids[hover]}/${data.year}`)}
            className={hover !== null ? "cursor-pointer" : undefined}
          >
            {plot.yt.map((t) => (
              <g key={`y${t}`}>
                <line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={plot.sy(t)}
                  y2={plot.sy(t)}
                  className="stroke-slot-border"
                />
                <text
                  x={PAD.left - 8}
                  y={plot.sy(t) + 4}
                  textAnchor="end"
                  className="fill-subtle text-[12px] tabular-nums"
                >
                  {showExplore(ym.format, t)}
                </text>
              </g>
            ))}
            {plot.xt.map((t) => (
              <text
                key={`x${t}`}
                x={plot.sx(t)}
                y={HEIGHT - PAD.bottom + 18}
                textAnchor="middle"
                className="fill-subtle text-[12px] tabular-nums"
              >
                {showExplore(xm.format, t)}
              </text>
            ))}
            <text
              x={(width - 16) / 2}
              y={HEIGHT - 8}
              textAnchor="middle"
              className="fill-subtle text-[12px]"
            >
              {xm.label} →
            </text>
            <line
              x1={plot.sx(stats.mx)}
              x2={plot.sx(stats.mx)}
              y1={PAD.top}
              y2={HEIGHT - PAD.bottom}
              strokeDasharray="4 4"
              className="stroke-subtle"
            />
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={plot.sy(stats.my)}
              y2={plot.sy(stats.my)}
              strokeDasharray="4 4"
              className="stroke-subtle"
            />
            {points.map((p) =>
              p.i === me ? null : (
                <circle
                  key={p.i}
                  cx={plot.sx(p.x)}
                  cy={plot.sy(p.y)}
                  r={p.i === hover ? 5 : 3}
                  className={
                    p.i === hover
                      ? "fill-ink stroke-background"
                      : "fill-accent/55 stroke-background"
                  }
                  strokeWidth={1}
                />
              ),
            )}
            {mine && (
              <g>
                <circle
                  cx={plot.sx(mine.x)}
                  cy={plot.sy(mine.y)}
                  r={7}
                  className="fill-ink stroke-background"
                  strokeWidth={2}
                />
              </g>
            )}
          </svg>
        ) : null}
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-2 pb-1 text-sm">
          {shown ? (
            <p className="text-ink">
              <Link
                href={`/aco/${data.ids[shown.i]}/${data.year}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {data.names[shown.i]}
              </Link>
              <span className="text-subtle">
                {" "}
                · {ym.label}: {showExplore(ym.format, shown.y)} · {xm.label}:{" "}
                {showExplore(xm.format, shown.x)}
              </span>
            </p>
          ) : (
            <p className="text-subtle">Point at a dot to see the ACO; tap it to open its page.</p>
          )}
          {stats && (
            <p className="text-subtle">
              Dashed: medians, {showExplore(xm.format, stats.mx)} and{" "}
              {showExplore(ym.format, stats.my)}.
              {plot && plot.edge ? ` ${plot.edge} beyond the middle 98% sit at the edge.` : ""}
            </p>
          )}
        </div>
      </div>

      <details className="rounded-card border px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium text-ink">
          All {points.length} ACOs as a table, highest {ym.label.toLowerCase()} first
        </summary>
        <div className="mt-3 max-h-96 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-background text-left text-subtle">
              <tr>
                <th className="py-1 pr-3 font-normal">ACO</th>
                <th className="py-1 pr-3 text-right font-normal">{ym.label}</th>
                <th className="py-1 text-right font-normal">{xm.label}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {sorted.map((p) => (
                <tr key={p.i} className={p.i === me ? "bg-accent-soft" : undefined}>
                  <td className="py-1 pr-3">
                    <Link
                      href={`/aco/${data.ids[p.i]}/${data.year}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {data.names[p.i]}
                    </Link>
                  </td>
                  <td className="py-1 pr-3 text-right">{showExplore(ym.format, p.y)}</td>
                  <td className="py-1 text-right">{showExplore(xm.format, p.x)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <p className="text-footer text-subtle">
        Source: CMS PY{data.year} results and quality files ({xm.field}; {ym.field}). ACOs that left
        mid-year are left out, because their per-person figures cover part of a year. Rates are as
        CMS published them, not adjusted for who an ACO serves or where.
      </p>
    </div>
  );
}
