"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Input } from "@dwl/ui/components/input";
import { percentileRank } from "@dwl/mssp-rules";
import { listCsv } from "@/lib/csv";
import { compactDollars, count, percent, signed, trackName } from "@/lib/format";
import { SIZE_BANDS, sizeBand } from "@/lib/peers";
import { acoHref, compareHref } from "@/lib/routes";
import { periodLabel } from "@/lib/series";
import type { ListRow, Year } from "@/lib/types";
import { History } from "./fact";
import { PercentileStrip } from "./percentile-strip";
import { Swarm } from "./swarm";
import { Tip } from "./tip";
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
  { key: "assigned_beneficiaries", label: "Patients", wide: true },
  { key: "benchmark_minus_expenditure", label: "Under target by", wide: true },
  { key: "savings_rate", label: "Savings rate and rank", wide: true },
  { key: "earned_savings_loss", label: "Paid or owed" },
  { key: "upside", label: "Worth catching up" },
  { key: "upside_observed", label: "If target falls", wide: true },
  { key: "quality_score", label: "Quality", wide: true },
];
const WIDE = "hidden md:table-cell";

const DEFAULT_SORT: SortKey = "earned_savings_loss";

const ACTION =
  "font-semibold text-accent underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const earnedText = (n: number) =>
  n === 0 ? "None" : n < 0 ? `Owes ${compactDollars(-n)}` : compactDollars(n);

/** One menu for every screen, so sorting stays in reach while the list scrolls. */
const SORTS: { value: string; label: string }[] = [
  { value: "earned_savings_loss:down", label: "Most paid" },
  { value: "savings_rate:down", label: "Best savings rate" },
  { value: "savings_rate:up", label: "Worst savings rate" },
  { value: "benchmark_minus_expenditure:down", label: "Most under target" },
  { value: "upside:down", label: "Most to gain" },
  { value: "quality_score:down", label: "Best quality" },
  { value: "assigned_beneficiaries:down", label: "Largest" },
  { value: "aco_name:up", label: "A to Z" },
];

const gain = (n: number | null) =>
  n === null ? "–" : Math.abs(n) < 1 ? "None" : signed(compactDollars(n), n);

/** On a phone each row shows the figure it's sorted by, then one more for context. */
function phoneFigures(r: ListRow, key: SortKey): [string, string] {
  const rate = `${percent(r.savings_rate)} saved`;
  switch (key) {
    case "savings_rate":
      return [
        percent(r.savings_rate),
        r.earned_savings_loss < 0
          ? earnedText(r.earned_savings_loss)
          : `${earnedText(r.earned_savings_loss)} paid`,
      ];
    case "benchmark_minus_expenditure":
      return [compactDollars(r.benchmark_minus_expenditure), rate];
    case "upside":
      return [gain(r.upside), r.upside_lever ?? "to gain"];
    case "quality_score":
      return [r.quality_score.toFixed(1), "quality"];
    case "assigned_beneficiaries":
      return [count(r.assigned_beneficiaries), "people"];
    case "aco_name":
    case "earned_savings_loss":
    case "upside_observed":
      return [earnedText(r.earned_savings_loss), rate];
  }
}

/** A savings rate that opens its own history. */
function Rate({
  row,
  year,
  history,
}: {
  row: ListRow;
  year: Year;
  history: { periods: string[]; typical: (number | null)[] };
}) {
  const all = history.periods.map((p, i) => ({
    period: p,
    label: periodLabel(p),
    value: row.rates[i] ?? null,
    typical: history.typical[i] ?? null,
  }));
  // From the year it joined.
  const points = all.slice(
    Math.max(
      0,
      all.findIndex((p) => p.value !== null),
    ),
  );
  const text = percent(row.savings_rate);
  if (points.filter((p) => p.value !== null).length < 2) return <>{text}</>;
  return (
    <Tip
      wide
      label={`${text}. Show ${row.aco_name}'s savings rate over the years`}
      content={
        <History
          title={`${row.aco_name}: savings rate`}
          points={points}
          current={String(year)}
          format={(n) => percent(n)}
          better="higher"
          zero
        />
      }
    >
      {text}
    </Tip>
  );
}

/** The savings-rate chart, then whatever the page puts under it, then the filters and the list. */
export function AcoList({
  rows,
  year,
  history,
  children,
}: {
  rows: ListRow[];
  year: Year;
  /** The periods each row's `rates` covers, and the typical ACO's rate in each. */
  history: { periods: string[]; typical: (number | null)[] };
  children?: ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useQuery();
  const [picked, setPicked] = useState<string[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const update = (changes: Record<string, string | null>) => setQuery(changes);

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

  const active = Object.keys(chosen).length;

  return (
    <>
      <section
        aria-labelledby="rates"
        className="mt-6 rounded-card bg-accent-soft px-5 pt-4 pb-3 md:px-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="rates" className="font-serif text-xl text-ink">
            Savings rate, {year}
          </h2>
          <p className="text-footer text-muted-foreground">
            One dot per ACO. Right of the line it came in under its target. Tap a dot to open it.
          </p>
        </div>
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
          better={null}
          href={(id) => acoHref(id, year)}
          label={`Savings rates of ${rows.length} ACOs, ${shown.length} matching the filters. The list below has them all.`}
          height={130}
        />
      </section>

      {children}

      <section aria-labelledby="every" className="mt-10">
        <h2 id="every" className="font-serif text-2xl text-ink">
          Every ACO
        </h2>
        <div className="sticky top-14 z-20 -mx-6 mt-3 border-b bg-background/95 px-6 py-3 backdrop-blur md:top-16 md:-mx-10 md:px-10">
          <div className="flex items-center gap-2">
            <label className="min-w-0 flex-1 sm:max-w-72">
              <span className="sr-only">Search by name or ID</span>
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name or ID"
                className="h-9"
              />
            </label>
            <label className="shrink-0">
              <span className="sr-only">Sort by</span>
              <select
                value={`${sort.key}:${sort.down ? "down" : "up"}`}
                onChange={(e) => {
                  const [key, dir] = e.target.value.split(":") as [SortKey, string];
                  update({
                    sort: key === DEFAULT_SORT ? null : key,
                    order: dir === "up" ? "up" : null,
                  });
                }}
                className="h-9 max-w-32 rounded-md border bg-background px-1.5 text-sm text-body focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:max-w-none"
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
                {!SORTS.some((s) => s.value === `${sort.key}:${sort.down ? "down" : "up"}`) && (
                  <option value={`${sort.key}:${sort.down ? "down" : "up"}`}>
                    {COLUMNS.find((c) => c.key === sort.key)!.label},{" "}
                    {sort.down ? "high to low" : "low to high"}
                  </option>
                )}
              </select>
            </label>
            <button
              type="button"
              aria-expanded={filtersOpen}
              aria-controls="filters"
              onClick={() => setFiltersOpen((o) => !o)}
              className={`h-9 shrink-0 rounded-md border px-2.5 text-sm ${ACTION}`}
            >
              Filters{active > 0 ? ` (${active})` : ""}
            </button>
          </div>
          <div
            id="filters"
            className={`${filtersOpen ? "grid" : "hidden"} mt-3 grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7`}
          >
            {FILTERS.map((f, i) => (
              <label key={f.key} className="text-footer font-medium text-ink">
                {f.label}
                <select
                  value={chosen[f.key] ?? ""}
                  onChange={(e) => update({ [f.key]: e.target.value || null })}
                  className="mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm text-body focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <option value="">All</option>
                  {options[i]!.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-footer">
            <p role="status" className="text-muted-foreground">
              {shown.length === rows.length
                ? `All ${count(rows.length)} ACOs`
                : `${count(shown.length)} of ${count(rows.length)} ACOs`}
            </p>
            {filtered && (
              <button type="button" onClick={clear} className={ACTION}>
                Clear
              </button>
            )}
            {shown.length > 0 && (
              <button type="button" onClick={download} className={ACTION}>
                Download CSV
              </button>
            )}
            <span className="hidden text-subtle sm:inline">Tick up to four to compare</span>
          </div>
        </div>
        {picked.length > 0 && (
          <div
            role="region"
            aria-label="ACOs to compare"
            className="fixed inset-x-0 bottom-20 z-30 px-4 md:bottom-6"
          >
            <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-x-4 gap-y-2 rounded-card border bg-background px-5 py-3 shadow-lg">
              <p className="min-w-0 flex-1 truncate text-footer text-ink">
                <span className="font-semibold">{picked.length} picked:</span>{" "}
                {picked.map((id) => rows.find((r) => r.aco_id === id)?.aco_name ?? id).join(", ")}
              </p>
              <button
                type="button"
                onClick={() => setPicked([])}
                className={`text-footer ${ACTION}`}
              >
                Clear
              </button>
              {picked.length >= 2 ? (
                <Link
                  href={compareHref(picked, year)}
                  className="rounded-full bg-accent px-4 py-2 text-footer font-semibold text-accent-foreground hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  Compare {picked.length} →
                </Link>
              ) : (
                <span className="text-footer text-subtle">Pick one more</span>
              )}
            </div>
          </div>
        )}

        {/* Every row is drawn; rows off screen skip layout and paint until they scroll near. */}
        <ul className="divide-y border-b md:hidden">
          {shown.map((r) => {
            const [main, more] = phoneFigures(r, sort.key);
            return (
              <li
                key={r.aco_id}
                className="flex items-center gap-3 py-2.5 [contain-intrinsic-size:auto_4rem] [content-visibility:auto]"
              >
                <input
                  type="checkbox"
                  aria-label={`Compare ${r.aco_name}`}
                  checked={picked.includes(r.aco_id)}
                  disabled={picked.length >= 4 && !picked.includes(r.aco_id)}
                  onChange={() => toggle(r.aco_id)}
                  className="size-4 shrink-0 accent-accent"
                />
                <Link
                  prefetch={false}
                  href={acoHref(r.aco_id, year)}
                  className="flex min-w-0 flex-1 items-center gap-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 leading-snug font-medium text-ink">
                      {r.aco_name}
                    </span>
                    <span className="block truncate text-footer text-subtle">
                      {r.aco_id} · {trackName(r.track)} ·{" "}
                      {r.service_area_states?.join(", ") ?? "area not published"}
                    </span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span
                      className={`block font-semibold ${r.earned_savings_loss < 0 && sort.key === "earned_savings_loss" ? "text-low" : "text-ink"}`}
                    >
                      {main}
                    </span>
                    <span className="block max-w-28 truncate text-footer text-subtle">{more}</span>
                  </span>
                </Link>
              </li>
            );
          })}
          {shown.length === 0 && <li className="py-8 text-center">No ACOs match.</li>}
        </ul>
        <div className="relative mt-2 hidden overflow-x-auto md:block">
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
              {shown.map((r) => (
                <tr key={r.aco_id} className="border-b hover:bg-accent-soft/40">
                  <td className="py-2">
                    <input
                      type="checkbox"
                      aria-label={`Compare ${r.aco_name}`}
                      checked={picked.includes(r.aco_id)}
                      disabled={picked.length >= 4 && !picked.includes(r.aco_id)}
                      onChange={() => toggle(r.aco_id)}
                      className="accent-accent"
                    />
                  </td>
                  <td className="py-2">
                    <Link
                      prefetch={false}
                      href={acoHref(r.aco_id, year)}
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
                      <span className="w-14 text-right">
                        <Rate row={r} year={year} history={history} />
                      </span>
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
      </section>
    </>
  );
}
