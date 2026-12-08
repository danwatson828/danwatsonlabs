import Link from "next/link";
import { pieceLabel, signedPoints, type PieceKey } from "@/lib/sources";
import type { SourcesRow } from "@/lib/sources-data";
import { PercentileStrip } from "./percentile-strip";

const pts = signedPoints;
const rate = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(1)}%`;
const growth = (v: number) => `${signedPoints(v)}%`;
const andList = (xs: string[]) =>
  xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

export function mainPiece(r: SourcesRow): { key: PieceKey; value: number } | null {
  const entries = Object.entries(r.points) as [PieceKey, number][];
  if (!entries.length) return null;
  const [key, value] = entries.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]!;
  return { key, value };
}

/** One sentence on what the group has in common, built only from what's on screen. */
export function compareSummary(rows: SourcesRow[], name: (id: string) => string): string {
  const out: string[] = [];
  const byOwn = rows.filter((r) => {
    const m = mainPiece(r);
    return m && (m.key === "own" || m.key === "rest") && m.value > 0;
  });
  if (byOwn.length === rows.length)
    out.push("Each saves mostly by spending below its own trended past.");
  else if (byOwn.length)
    out.push(
      `${andList(byOwn.map((r) => name(r.id)))} ${byOwn.length === 1 ? "saves" : "save"} mostly by spending below ${byOwn.length === 1 ? "its" : "their"} own trended past.`,
    );
  const rich = rows.filter((r) => (r.percentiles.targetPerExpected ?? 0) >= 80);
  if (rich.length)
    out.push(
      `${andList(rich.map((r) => name(r.id)))} ${rich.length === 1 ? "has a target" : "have targets"} above 80% of ACOs for how sick ${rich.length === 1 ? "its" : "their"} patients are.`,
    );
  const lean = rows.filter((r) => (r.percentiles.targetPerExpected ?? 100) <= 20);
  if (lean.length)
    out.push(
      `${andList(lean.map((r) => name(r.id)))} ${lean.length === 1 ? "has a target" : "have targets"} below 80% of ACOs for how sick ${lean.length === 1 ? "its" : "their"} patients are.`,
    );
  const users = rows.filter((r) => (r.percentiles.admissions ?? 0) >= 75 && r.rate > 0);
  if (users.length)
    out.push(
      `${andList(users.map((r) => name(r.id)))} ${users.length === 1 ? "saves" : "save"} despite admitting more patients to hospital than three quarters of ACOs.`,
    );
  return out.join(" ");
}

interface Line {
  label: string;
  value: string;
  percentile?: number;
  judged?: boolean;
}

function linesOf(r: SourcesRow): Line[] {
  const p = r.percentiles;
  const pieces: Line[] = (["own", "rest", "adjustment", "risk"] as const).flatMap((k) =>
    r.points[k] === undefined
      ? []
      : [{ label: pieceLabel(k, r.kind), value: `${pts(r.points[k]!)} pts` }],
  );
  return [
    { label: "Savings rate", value: rate(r.rate), percentile: p.rate, judged: true },
    ...pieces,
    ...(r.targetPerExpected === null
      ? []
      : [
          {
            label: "Target per expected dollar",
            value: `$${r.targetPerExpected.toFixed(2)}`,
            percentile: p.targetPerExpected,
          },
        ]),
    ...(r.spendPerExpected === null
      ? []
      : [
          {
            label: "Spending per expected dollar",
            value: `$${r.spendPerExpected.toFixed(2)}`,
            percentile: p.spendPerExpected,
          },
        ]),
    ...(r.hccPy === null
      ? []
      : [{ label: "Risk score", value: r.hccPy.toFixed(2), percentile: p.hccPy }]),
    ...(r.hccGrowth === null
      ? []
      : [
          {
            label: "Risk change since base years",
            value: growth(r.hccGrowth),
            percentile: p.hccGrowth,
          },
        ]),
    {
      label: "Admissions per 1,000",
      value: Math.round(r.admissions).toLocaleString("en-US"),
      percentile: p.admissions,
    },
    {
      label: "ER visits per 1,000",
      value: Math.round(r.edVisits).toLocaleString("en-US"),
      percentile: p.edVisits,
    },
  ];
}

/** How each ACO in a comparison saved: the pieces, the money for its patients, its risk. */
export function CompareSources({
  rows,
  name,
  href,
}: {
  rows: SourcesRow[];
  name: Record<string, string>;
  href: (id: string) => string;
}) {
  return (
    <ul
      className={`grid gap-4 sm:grid-cols-2 ${rows.length === 3 ? "lg:grid-cols-3" : rows.length === 4 ? "lg:grid-cols-4" : ""}`}
    >
      {rows.map((r) => (
        <li key={r.id} className="rounded-card border p-4">
          <Link
            href={href(r.id)}
            className="font-semibold text-ink underline-offset-4 hover:underline"
          >
            {name[r.id]}
          </Link>
          <dl className="mt-2 text-footer">
            {linesOf(r).map((l) => (
              <div key={l.label} className="border-b py-2 last:border-b-0">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-ink">{l.label}</dt>
                  <dd className="shrink-0 font-semibold text-ink tabular-nums">{l.value}</dd>
                </div>
                {l.percentile !== undefined && (
                  <dd className="mt-1">
                    <PercentileStrip percentile={l.percentile} judged={!!l.judged} words={false} />
                  </dd>
                )}
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}
