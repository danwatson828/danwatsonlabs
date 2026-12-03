"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Input } from "@dwl/ui/components/input";
import { percentileRank } from "@dwl/mssp-rules";
import { listCsv } from "@/lib/csv";
import { compactDollars, count, percent, signed, trackName } from "@/lib/format";
import { SIZE_BANDS, sizeBand } from "@/lib/peers";
import type { ListRow, Year } from "@/lib/types";
import { PercentileStrip } from "./percentile-strip";
import { Swarm } from "./swarm";
import { useQuery } from "./use-query";

type SortKey =
  | "aco_name"
  | "assigned_beneficiaries"
  | "savings_rate"
  | "benchmark_minus_expenditure"
  | "earned_savings_loss"
  | "upside"
  | "upside_observed"
  | "quality_score";

const NO_STATE = "Not published";
const FILTERS: {
  key: string;
  label: string;
  of: (r: ListRow) => string[];
  /** Order of the choices, where the alphabet gets it wrong. */
  rank?: (option: string) => number;
}[] = [
  { key: "track", label: "Track", of: (r) => [trackName(r.track)] },
  {
    key: "risk",
    label: "Risk model",
    of: (r) => [r.risk_model === "two_sided" ? "Two-sided" : "One-sided"],
  },
  {
    key: "revenue",
    label: "Revenue",
    of: (r) => [r.revenue_category === "low" ? "Low revenue" : "High revenue"],
  },
  {
    key: "size",
    label: "Size",
    of: (r) => [sizeBand(r.assigned_beneficiaries)],
    rank: (o) => SIZE_BANDS.indexOf(o),
  },
  {
    key: "state",
    label: "State",
    of: (r) => r.service_area_states ?? [NO_STATE],
    rank: (o) => (o === NO_STATE ? 1 : 0),
  },
  {
    key: "result",
    label: "Result",
    of: (r) => [
      r.earned_savings_loss > 0 ? "Earned" : r.earned_savings_loss < 0 ? "Owed" : "Neither",
    ],
  },
  {
    key: "quality",
    label: "Quality standard",
    of: (r) => [r.met_quality_standard ? "Met" : "Not met"],
  },
];

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "aco_name", label: "ACO" },
  { key: "assigned_beneficiaries", label: "Beneficiaries" },
  { key: "benchmark_minus_expenditure", label: "Gross savings" },
  { key: "savings_rate", label: "Savings rate, percentile" },
  { key: "earned_savings_loss", label: "Earned or owed" },
  { key: "upside", label: "Upside" },
  { key: "upside_observed", label: "Reality check" },
  { key: "quality_score", label: "Quality" },
];

const DEFAULT_SORT: SortKey = "earned_savings_loss";

const ACTION =
  "font-semibold text-accent underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const gain = (n: number | null) =>
  n === null ? "–" : Math.abs(n) < 1 ? "None" : signed(compactDollars(n), n);

export function AcoList({ rows, year }: { rows: ListRow[]; year: Year }) {
  const [search, setSearch] = useState("");
  const [query, update] = useQuery();
  const [picked, setPicked] = useState<string[]>([]);

  const options = useMemo(
    () =>
      FILTERS.map((f) =>
        [...new Set(rows.flatMap(f.of))].sort(
          (a, b) => (f.rank?.(a) ?? 0) - (f.rank?.(b) ?? 0) || a.localeCompare(b),
        ),
      ),
    [rows],
  );

  const chosen = useMemo(
    () =>
      Object.fromEntries(
        FILTERS.flatMap((f, i) => {
          const value = query.get(f.key);
          return value && options[i]!.includes(value) ? [[f.key, value]] : [];
        }),
      ),
    [query, options],
  );
  const sort = useMemo(
    () => ({
      key: COLUMNS.find((c) => c.key === query.get("sort"))?.key ?? DEFAULT_SORT,
      down: query.get("order") !== "up",
    }),
    [query],
  );

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = rows.filter(
      (r) =>
        (!q || r.aco_name.toLowerCase().includes(q) || r.aco_id.toLowerCase().includes(q)) &&
        FILTERS.every((f) => !chosen[f.key] || f.of(r).includes(chosen[f.key]!)),
    );
    const { key, down } = sort;
    out.sort((a, b) => {
      const x = a[key];
      const y = b[key];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      const order = typeof x === "string" ? x.localeCompare(y as string) : x - (y as number);
      return down ? -order : order;
    });
    return out;
  }, [rows, search, chosen, sort]);

  const ids = useMemo(() => new Set(shown.map((r) => r.aco_id)), [shown]);
  const dots = useMemo(
    () =>
      rows.map((r) => ({
        id: r.aco_id,
        name: r.aco_name,
        value: r.savings_rate,
        muted: !ids.has(r.aco_id),
      })),
    [rows, ids],
  );
  const percentiles = useMemo(() => {
    const rates = rows.map((r) => r.savings_rate);
    return new Map(
      rows.map((r, i) => [
        r.aco_id,
        percentileRank(
          r.savings_rate,
          rates.filter((_, j) => j !== i),
          "higher",
        ),
      ]),
    );
  }, [rows]);

  const filtered = search.trim() !== "" || Object.keys(chosen).length > 0;
  const clear = () => {
    setSearch("");
    update(Object.fromEntries(FILTERS.map((f) => [f.key, null])));
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([listCsv(shown, year)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `mssp-acos-py${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(0, 4)));

  return (
    <section aria-label="ACO list" className="mt-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-full text-footer font-medium text-ink sm:w-64">
          Search
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name or ID"
            className="mt-1"
          />
        </label>
        {FILTERS.map((f, i) => (
          <label key={f.key} className="text-footer font-medium text-ink">
            {f.label}
            <select
              value={chosen[f.key] ?? ""}
              onChange={(e) => update({ [f.key]: e.target.value || null })}
              className="mt-1 block h-9 rounded-md border bg-background px-2 text-sm text-body focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <option value="">All</option>
              {options[i]!.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
        ))}
      </div>

      <div className="mt-6 rounded-card bg-accent-soft p-5 md:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-serif text-2xl text-ink">Savings rate, PY{year}</h2>
          <p className="text-footer text-muted-foreground">
            Each dot is an ACO; blue ones match the filters. Hover for a name, click to open. The
            ends hold the top and bottom 1%.
          </p>
        </div>
        <Swarm
          dots={dots}
          format={(n) => percent(n)}
          marks={[
            { value: -0.05, label: "−5%" },
            { value: 0, label: "At benchmark", main: true },
            { value: 0.05, label: "5%" },
            { value: 0.1, label: "10%" },
            { value: 0.15, label: "15%" },
          ]}
          better="higher"
          href={(id) => `/aco/${id}/${year}`}
          label={`Savings rates of ${rows.length} ACOs, ${shown.length} matching the filters. The table below lists them.`}
          height={250}
        />
      </div>

      <div className="mt-5 flex min-h-9 flex-wrap items-center justify-between gap-3 text-footer">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <p role="status">
            {count(shown.length)} of {count(rows.length)} ACOs
          </p>
          {filtered && (
            <button type="button" onClick={clear} className={ACTION}>
              Clear filters
            </button>
          )}
          {shown.length > 0 && (
            <button type="button" onClick={download} className={ACTION}>
              Download CSV
            </button>
          )}
        </div>
        {picked.length >= 2 ? (
          <Link
            href={`/compare?year=${year}&ids=${picked.join(",")}`}
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            Compare {picked.length} ACOs →
          </Link>
        ) : (
          <span className="text-subtle">Tick two to four ACOs to compare</span>
        )}
      </div>

      <div className="mt-2 relative overflow-x-auto">
        <table className="w-full min-w-[70rem] text-sm">
          <thead>
            <tr className="border-b text-left text-footer text-muted-foreground">
              <th scope="col" className="w-8 py-2">
                <span className="sr-only">Compare</span>
              </th>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={sort.key !== c.key ? "none" : sort.down ? "descending" : "ascending"}
                  className={`py-2 ${c.key === "aco_name" ? "" : "pl-4 text-right"}`}
                >
                  <button
                    type="button"
                    className="font-semibold hover:text-ink"
                    onClick={() => {
                      const down = sort.key === c.key ? !sort.down : c.key !== "aco_name";
                      update({
                        sort: c.key === DEFAULT_SORT ? null : c.key,
                        order: down ? null : "up",
                      });
                    }}
                  >
                    {c.label}
                    <span aria-hidden="true">
                      {sort.key === c.key ? (sort.down ? " ↓" : " ↑") : ""}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {shown.map((r) => (
              <tr key={r.aco_id} className="border-b">
                <td className="py-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Compare ${r.aco_name}`}
                    checked={picked.includes(r.aco_id)}
                    disabled={picked.length >= 4 && !picked.includes(r.aco_id)}
                    onChange={() => toggle(r.aco_id)}
                    className="accent-accent"
                  />
                </td>
                <td className="py-2.5">
                  <Link
                    prefetch={false}
                    href={`/aco/${r.aco_id}/${year}`}
                    className="font-medium text-ink underline-offset-4 hover:underline"
                  >
                    {r.aco_name}
                  </Link>
                  <span className="block text-footer text-subtle">
                    {r.aco_id} · {trackName(r.track)} · {r.revenue_category} revenue
                  </span>
                </td>
                <td className="pl-4 text-right">{count(r.assigned_beneficiaries)}</td>
                <td className="pl-4 text-right">{compactDollars(r.benchmark_minus_expenditure)}</td>
                <td className="w-64 pl-4">
                  <span className="flex items-center gap-3">
                    <span className="w-14 text-right">{percent(r.savings_rate)}</span>
                    <span className="flex-1">
                      <PercentileStrip percentile={percentiles.get(r.aco_id)!} words={false} />
                    </span>
                  </span>
                </td>
                <td className="pl-4 text-right font-medium text-ink">
                  {r.earned_savings_loss === 0
                    ? "None"
                    : r.earned_savings_loss < 0
                      ? `Owes ${compactDollars(-r.earned_savings_loss)}`
                      : compactDollars(r.earned_savings_loss)}
                </td>
                <td className="pl-4 text-right">
                  <span className="font-medium text-ink">{gain(r.upside)}</span>
                  {r.upside !== null && r.upside >= 1 && r.upside_lever && (
                    <span className="block text-footer text-subtle">{r.upside_lever}</span>
                  )}
                </td>
                <td className="pl-4 text-right">{gain(r.upside_observed)}</td>
                <td className="pl-4 text-right">{r.quality_score.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="py-8 text-center">No ACOs match these filters.</p>}
      </div>
    </section>
  );
}
