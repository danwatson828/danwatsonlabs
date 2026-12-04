"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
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

/** Wide columns are left off a phone; the savings rate moves under the name there. */
const COLUMNS: { key: SortKey; label: string; wide?: true }[] = [
  { key: "aco_name", label: "ACO" },
  { key: "assigned_beneficiaries", label: "Beneficiaries", wide: true },
  { key: "benchmark_minus_expenditure", label: "Gross savings", wide: true },
  { key: "savings_rate", label: "Savings rate, percentile", wide: true },
  { key: "earned_savings_loss", label: "Earned or owed" },
  { key: "upside", label: "Upside" },
  { key: "upside_observed", label: "Reality check", wide: true },
  { key: "quality_score", label: "Quality", wide: true },
];
const WIDE = "hidden md:table-cell";

/** Rows drawn at first, and added per click: the page never draws every ACO unasked. */
const PAGE = 25;

const DEFAULT_SORT: SortKey = "earned_savings_loss";

const ACTION =
  "font-semibold text-accent underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const earnedText = (n: number) =>
  n === 0 ? "None" : n < 0 ? `Owes ${compactDollars(-n)}` : compactDollars(n);

/** A phone has no column headers to click, so it sorts from a menu. */
const PHONE_SORTS = [
  { value: "earned_savings_loss:down", label: "Earned, most first" },
  { value: "savings_rate:down", label: "Savings rate, highest first" },
  { value: "savings_rate:up", label: "Savings rate, lowest first" },
  { value: "upside:down", label: "Upside, largest first" },
  { value: "assigned_beneficiaries:down", label: "Size, largest first" },
  { value: "aco_name:up", label: "Name, A to Z" },
];

const gain = (n: number | null) =>
  n === null ? "–" : Math.abs(n) < 1 ? "None" : signed(compactDollars(n), n);

/** The savings-rate chart, then whatever the page puts under it, then the filters and the list. */
export function AcoList({
  rows,
  year,
  children,
}: {
  rows: ListRow[];
  year: Year;
  children?: ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useQuery();
  const [picked, setPicked] = useState<string[]>([]);
  const [limit, setLimit] = useState(PAGE);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const update = (changes: Record<string, string | null>) => {
    setLimit(PAGE);
    setQuery(changes);
  };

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
    setLimit(PAGE);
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

  const visible = shown.slice(0, limit);
  const active = Object.keys(chosen).length;

  return (
    <>
      <section aria-labelledby="rates" className="mt-6 rounded-card bg-accent-soft p-5 md:p-8">
        <h2 id="rates" className="font-serif text-2xl text-ink">
          Savings rate, {year}
        </h2>
        <p className="mt-1 max-w-2xl text-footer text-muted-foreground">
          Each dot is an ACO, placed by how far it came in under its spending target. Left of the
          line, it went over. Hover or tap for a name; the filters below grey out the rest.
        </p>
        <Swarm
          dots={dots}
          format={(n) => percent(n)}
          marks={[
            { value: -0.05, label: "−5%" },
            { value: 0, label: "On target", main: true },
            { value: 0.05, label: "5%" },
            { value: 0.1, label: "10%" },
            { value: 0.15, label: "15%" },
          ]}
          better="higher"
          href={(id) => `/aco/${id}/${year}`}
          label={`Savings rates of ${rows.length} ACOs, ${shown.length} matching the filters. The table below lists them.`}
          height={250}
        />
        <p className="mt-1 text-footer text-subtle">
          The few past either end are drawn at the edge.
        </p>
      </section>

      {children}

      <section aria-labelledby="every" className="mt-12">
        <h2 id="every" className="font-serif text-2xl text-ink">
          Every ACO
        </h2>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="w-full text-footer font-medium text-ink sm:w-64">
            Search
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLimit(PAGE);
              }}
              placeholder="Name or ID"
              className="mt-1"
            />
          </label>
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="filters"
            onClick={() => setFiltersOpen((o) => !o)}
            className={`h-9 rounded-md border px-3 text-sm md:hidden ${ACTION}`}
          >
            Filters{active > 0 ? ` (${active})` : ""}
          </button>
        </div>
        <div
          id="filters"
          className={`${filtersOpen ? "grid" : "hidden"} mt-3 grid-cols-2 gap-3 md:flex md:flex-wrap md:items-end`}
        >
          {FILTERS.map((f, i) => (
            <label key={f.key} className="text-footer font-medium text-ink">
              {f.label}
              <select
                value={chosen[f.key] ?? ""}
                onChange={(e) => update({ [f.key]: e.target.value || null })}
                className="mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm text-body focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:w-auto"
              >
                <option value="">All</option>
                {options[i]!.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
          ))}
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

        <label className="mt-3 flex items-center gap-2 text-footer font-medium text-ink md:hidden">
          Sort by
          <select
            value={`${sort.key}:${sort.down ? "down" : "up"}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(":") as [SortKey, string];
              update({
                sort: key === DEFAULT_SORT ? null : key,
                order: dir === "up" ? "up" : null,
              });
            }}
            className="h-9 flex-1 rounded-md border bg-background px-2 text-sm text-body focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {PHONE_SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
            {!PHONE_SORTS.some((s) => s.value === `${sort.key}:${sort.down ? "down" : "up"}`) && (
              <option value={`${sort.key}:${sort.down ? "down" : "up"}`}>
                {COLUMNS.find((c) => c.key === sort.key)!.label},{" "}
                {sort.down ? "high to low" : "low to high"}
              </option>
            )}
          </select>
        </label>
        <ul className="mt-3 divide-y border-y md:hidden">
          {visible.map((r) => (
            <li key={r.aco_id} className="flex gap-3 py-3">
              <input
                type="checkbox"
                aria-label={`Compare ${r.aco_name}`}
                checked={picked.includes(r.aco_id)}
                disabled={picked.length >= 4 && !picked.includes(r.aco_id)}
                onChange={() => toggle(r.aco_id)}
                className="mt-1 accent-accent"
              />
              <div className="min-w-0 flex-1">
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
                <dl className="mt-2 grid grid-cols-3 gap-2 text-footer tabular-nums">
                  <div>
                    <dt className="text-subtle">Savings rate</dt>
                    <dd className="text-ink">{percent(r.savings_rate)}</dd>
                  </div>
                  <div>
                    <dt className="text-subtle">Earned</dt>
                    <dd className="font-medium text-ink">{earnedText(r.earned_savings_loss)}</dd>
                  </div>
                  <div>
                    <dt className="text-subtle">Upside</dt>
                    <dd className="text-ink">{gain(r.upside)}</dd>
                  </div>
                </dl>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-2 relative hidden overflow-x-auto md:block">
          <table className="w-full text-sm md:min-w-[70rem]">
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
                    className={`py-2 ${c.key === "aco_name" ? "" : "pl-4 text-right"} ${c.wide ? WIDE : ""}`}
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
              {visible.map((r) => (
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
                  <td className={`pl-4 text-right ${WIDE}`}>{count(r.assigned_beneficiaries)}</td>
                  <td className={`pl-4 text-right ${WIDE}`}>
                    {compactDollars(r.benchmark_minus_expenditure)}
                  </td>
                  <td className={`w-64 pl-4 ${WIDE}`}>
                    <span className="flex items-center gap-3">
                      <span className="w-14 text-right">{percent(r.savings_rate)}</span>
                      <span className="flex-1">
                        <PercentileStrip percentile={percentiles.get(r.aco_id)!} words={false} />
                      </span>
                    </span>
                  </td>
                  <td className="pl-4 text-right font-medium text-ink">
                    {earnedText(r.earned_savings_loss)}
                  </td>
                  <td className="pl-4 text-right">
                    <span className="font-medium text-ink">{gain(r.upside)}</span>
                    {r.upside !== null && r.upside >= 1 && r.upside_lever && (
                      <span className="block text-footer text-subtle">{r.upside_lever}</span>
                    )}
                  </td>
                  <td className={`pl-4 text-right ${WIDE}`}>{gain(r.upside_observed)}</td>
                  <td className={`pl-4 text-right ${WIDE}`}>{r.quality_score.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="py-8 text-center">No ACOs match these filters.</p>}
        </div>
        {shown.length > visible.length && (
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-footer">
            <span className="text-muted-foreground">
              Showing {count(visible.length)} of {count(shown.length)}
            </span>
            <button type="button" onClick={() => setLimit((l) => l + PAGE)} className={ACTION}>
              Show {Math.min(PAGE, shown.length - visible.length)} more
            </button>
            <button type="button" onClick={() => setLimit(shown.length)} className={ACTION}>
              Show all
            </button>
          </div>
        )}
      </section>
    </>
  );
}
