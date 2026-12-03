"use client";

import Link from "next/link";
import { useMemo } from "react";
import { compactDollars, signed } from "@/lib/format";
import {
  BAND_TEXT,
  bandOf,
  compareAll,
  COMPOSITION,
  CRITERIA,
  DEFAULT_CRITERIA,
  DISAGREE,
  METRICS,
  MIN_PEERS,
  ordinal,
  peersOn,
  show,
  spread,
  standing,
  type Basis,
  type Criterion,
  type MetricKey,
  type Mine,
  type Row,
  type Standing,
} from "@/lib/performance";
import type { Year } from "@/lib/types";
import { parseView, viewPatch, type View } from "@/lib/view";
import { Opportunity, type OpportunityProps } from "./opportunity";
import { PercentileStrip } from "./percentile-strip";
import { Swarm } from "./swarm";
import { useQuery } from "./use-query";

interface Props {
  id: string;
  rows: Row[];
  year: Year;
  mine: Mine;
  /** What each measure's proof concluded. Measures with none were never candidates. */
  proof: Partial<Record<MetricKey, Proof>>;
  scenario: Omit<OpportunityProps, "standings" | "peerCount">;
}

export interface Proof {
  /** Plain name of the model that passed, or null. */
  model: string | null;
  /** Held-out share of the spread it explains. */
  r2: number | null;
}

const BASES: { key: Basis; label: string; note: string }[] = [
  { key: "contract", label: "Similar contracts", note: "Rates as published" },
  { key: "patients", label: "Similar patients", note: "30 closest mixes, rates as published" },
  { key: "modeled", label: "Modeled", note: "Adjusted only where a model passed" },
];
const percentText = (n: number) => `${(n * 100).toFixed(1)}%`;

const GROUPS = ["Results", "Use", "Where the money goes"] as const;
const lower = (label: string) => label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
const list = (items: string[]) =>
  items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="rounded-full border px-4 py-1.5 text-footer font-semibold text-muted-foreground transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-foreground"
    >
      {children}
    </button>
  );
}

export function Performance({ id, rows, year, mine, proof, scenario }: Props) {
  const me = rows.find((r) => r.id === id)!;
  const [query, update] = useQuery();
  const available = useMemo<Record<Basis, boolean>>(
    () => ({
      contract: true,
      patients: mine.similar !== null,
      modeled: Object.values(me.expected).some((v) => v !== null),
    }),
    [me, mine],
  );
  const {
    basis,
    criteria,
    metric: selected,
  } = useMemo(() => parseView(query, available), [query, available]);
  const change = (view: Partial<View>) => update(viewPatch(view));

  const peers = useMemo(
    () => peersOn(basis, me, rows, criteria, mine),
    [basis, me, rows, criteria, mine],
  );
  const standings = useMemo(
    () =>
      Object.fromEntries(
        METRICS.map((m) => [m.key, standing(me, peers, m, basis === "modeled", mine)]),
      ) as Record<MetricKey, Standing | null>,
    [me, peers, basis, mine],
  );
  const comparisons = useMemo(
    () =>
      Object.fromEntries(
        METRICS.map((m) => [m.key, compareAll(me, rows, criteria, mine, m)]),
      ) as Record<MetricKey, ReturnType<typeof compareAll>>,
    [me, rows, criteria, mine],
  );
  const toggle = (c: Criterion) =>
    change({
      criteria: criteria.includes(c) ? criteria.filter((x) => x !== c) : [...criteria, c],
    });

  // Opening a peer keeps the way of comparing.
  const kept = query.toString();
  const href = (other: string) => `/aco/${other}/${year}${kept && `?${kept}`}`;
  const savings = standings.savings_rate;
  const judged = METRICS.filter((m) => m.better && m.group === "Use")
    .flatMap((m) => standings[m.key] ?? [])
    .sort((a, b) => b.percentile - a.percentile);
  const best = judged[0];
  const worst = judged.at(-1);
  // Opens on the weakest use measure until a row is picked.
  const shown = selected ?? worst?.metric.key ?? "savings_rate";
  const open = standings[shown];
  const national = criteria.length === 0;
  const described =
    basis === "patients"
      ? `the PY${year} ACOs closest to its own people on age, sex, dual, disabled, ESRD and institutionalized shares`
      : national
        ? `every PY${year} ACO in the country`
        : `PY${year} ACOs that match on ${list(
            CRITERIA.filter((c) => criteria.includes(c.key)).map((c) => c.of(me)),
          )}`;

  return (
    <>
      <section aria-label="Peer group" className="mt-10 rounded-card border p-5">
        <div role="group" aria-label="Compare with" className="grid gap-3 sm:grid-cols-3">
          {BASES.map((b) => (
            <button
              key={b.key}
              type="button"
              aria-pressed={basis === b.key}
              disabled={!available[b.key]}
              onClick={() => change({ basis: b.key })}
              className="rounded-card border p-4 text-left transition-colors hover:bg-slot focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60 disabled:hover:bg-transparent aria-pressed:border-accent aria-pressed:bg-accent-soft"
            >
              <span className="block font-serif text-2xl text-ink">{b.label}</span>
              <span className="text-footer text-muted-foreground">
                {available[b.key]
                  ? b.note
                  : "No fair match: too small, part-year or unlike the rest"}
              </span>
            </button>
          ))}
        </div>
        {basis !== "patients" && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="mr-1 font-semibold text-ink">Peers share its</span>
            {CRITERIA.map((c) => (
              <Chip key={c.key} on={criteria.includes(c.key)} onClick={() => toggle(c.key)}>
                {c.label}
              </Chip>
            ))}
            <Chip
              on={national}
              onClick={() => change({ criteria: national ? DEFAULT_CRITERIA : [] })}
            >
              Whole country
            </Chip>
          </div>
        )}
        <p className="mt-4 max-w-3xl text-sm" role="status">
          <span className="font-semibold text-ink">
            {peers.length} {peers.length === 1 ? "peer" : "peers"}:
          </span>{" "}
          {described}.{" "}
          {basis === "modeled"
            ? "Where a model passed every test, peers are restated as if they served this ACO's people. Everything else is as published."
            : "Nothing is adjusted."}{" "}
          {mine.similar === null &&
            "No ACO is a fair match for the people it serves, so treat its use and spend percentiles with care. "}
          <Link
            href="/case-mix"
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            See the proof
          </Link>
        </p>
        {basis === "patients" && me.composition && <Balance me={me} peers={peers} rows={rows} />}
        {peers.length < MIN_PEERS && (
          <p className="mt-2 text-sm font-medium text-low">
            That&apos;s fewer than {MIN_PEERS}, too few for a percentile. Turn off a filter.
          </p>
        )}
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold text-accent">See the peers</summary>
          <ul className="mt-3 columns-1 gap-8 sm:columns-2 lg:columns-3">
            {[...peers]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((p) => (
                <li key={p.id} className="mb-1 break-inside-avoid">
                  <Link
                    prefetch={false}
                    href={href(p.id)}
                    className="underline-offset-4 hover:text-ink hover:underline"
                  >
                    {p.name}
                  </Link>
                </li>
              ))}
          </ul>
        </details>
      </section>

      {savings && (
        <section
          aria-label="Overall standing"
          className="mt-6 rounded-card bg-accent-soft p-6 md:p-10"
        >
          <div className="grid items-center gap-8 lg:grid-cols-[20rem_1fr] lg:gap-14">
            <div>
              <p className="text-link font-semibold text-accent">Savings rate against peers</p>
              <p className="mt-2 font-serif text-ink tabular-nums">
                <span className="text-display">{ordinal(savings.percentile)}</span>{" "}
                <span className="text-2xl">percentile</span>
              </p>
              <p className="mt-2 text-lead text-ink">
                Ranks {savings.rank} of {savings.of} at {show(savings.metric, savings.value)}.
              </p>
              {best && worst && best !== worst && (
                <p className="mt-3">
                  {best.percentile >= 50 ? "Best on" : "Least behind on"}{" "}
                  <strong className="text-ink">{lower(best.metric.label)}</strong> (
                  {ordinal(best.percentile)} percentile).{" "}
                  {worst.percentile < 50 ? "Furthest behind on" : "Least ahead on"}{" "}
                  <strong className="text-ink">{lower(worst.metric.label)}</strong> (
                  {ordinal(worst.percentile)} percentile).
                </p>
              )}
            </div>
            <div className="min-w-0">
              <Swarm
                dots={savings.peers}
                me={{ id, name: me.name, value: savings.value }}
                format={(n) => show(savings.metric, n)}
                marks={[
                  {
                    value: savings.median,
                    label: `Median ${show(savings.metric, savings.median)}`,
                    main: true,
                  },
                  { value: savings.p90, label: `90th ${show(savings.metric, savings.p90)}` },
                ]}
                better="higher"
                href={href}
                label={`Savings rate of this ACO, ${show(savings.metric, savings.value)}, among ${savings.peers.length} peers. Median ${show(savings.metric, savings.median)}.`}
                height={210}
              />
              <p className="mt-2 text-footer text-muted-foreground">
                Each dot is a peer. Hover for its name, click to open it.
              </p>
            </div>
          </div>
        </section>
      )}

      <section className="mt-14">
        <h2 className="font-serif text-heading text-ink">Where it stands</h2>
        <p className="mt-2 max-w-3xl">
          Percentile among the peers above; 100 is best. The thin line runs across the three ways of
          comparing, so a long line means the answer depends on who it&apos;s compared with. Pick a
          row to see why.
        </p>
        <div className="mt-6 grid gap-10 lg:grid-cols-[1.25fr_1fr]">
          <div className="min-w-0 space-y-8">
            {GROUPS.map((g) => (
              <div key={g}>
                <h3 className="border-b pb-2 text-link font-semibold text-ink">{g}</h3>
                <ul>
                  {METRICS.filter((m) => m.group === g).map((m) => {
                    const s = standings[m.key];
                    const raw = me.value[m.key];
                    return (
                      <li key={m.key} className="border-b">
                        <button
                          type="button"
                          aria-pressed={shown === m.key}
                          disabled={!s}
                          onClick={() => change({ metric: m.key })}
                          className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 rounded-md px-3 py-3 text-left text-sm transition-colors hover:bg-slot focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:ring-2 aria-pressed:ring-accent sm:grid-cols-[9.5rem_4.5rem_1fr]"
                        >
                          <span className="font-medium text-ink">{m.label}</span>
                          <span className="text-right font-medium text-ink tabular-nums">
                            {raw === null ? "–" : show(m, raw)}
                          </span>
                          <span className="col-span-2 sm:col-span-1">
                            {s ? (
                              <PercentileStrip
                                percentile={s.percentile}
                                judged={m.better !== null}
                                spread={spread(comparisons[m.key])}
                              />
                            ) : (
                              <span className="block text-right text-subtle">
                                {raw === null ? "Not published" : "Too few peers"}
                              </span>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>

          <div className="min-w-0 lg:sticky lg:top-6 lg:self-start">
            {open && (
              <div className="rounded-card border p-6">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-serif text-2xl text-ink">{open.metric.label}</h3>
                  <span className="text-footer text-subtle">{open.metric.unit}</span>
                </div>
                <p className="mt-2 text-sm">
                  <strong className="text-ink">{show(open.metric, open.value)}</strong>
                  {open.metric.better ? (
                    <>
                      : {ordinal(open.percentile)} percentile, {open.rank} of {open.of}.{" "}
                      {BAND_TEXT[bandOf(open.percentile)]}.
                    </>
                  ) : (
                    <>
                      : higher than {Math.round(open.percentile)}% of peers. Neither direction is
                      better on its own.
                    </>
                  )}
                </p>
                {open.metric.format === "dollars" && open.metric.key !== "earned" && (
                  <p className="mt-1 text-sm">
                    Gap to the median:{" "}
                    <strong className="text-ink">
                      {signed(
                        compactDollars((open.value - open.median) * scenario.baseline.personYears),
                        open.value - open.median,
                      )}
                    </strong>{" "}
                    a year.
                  </p>
                )}
                <div className="mt-4">
                  <Swarm
                    key={open.metric.key}
                    dots={open.peers}
                    me={{ id, name: me.name, value: open.value }}
                    format={(n) => show(open.metric, n)}
                    marks={[
                      { value: open.median, label: `Median ${show(open.metric, open.median)}` },
                    ]}
                    better={open.metric.better}
                    href={href}
                    label={`${open.metric.label}: this ACO ${show(open.metric, open.value)}, peer median ${show(open.metric, open.median)}, ${open.peers.length} peers.`}
                  />
                </div>
                <table className="mt-5 w-full text-sm tabular-nums">
                  <caption className="sr-only">Peer statistics</caption>
                  <tbody>
                    {(
                      [
                        ["This ACO", open.value],
                        [open.adjusted ? "Expected for its people" : null, open.expected ?? 0],
                        [
                          "Best tenth begins at",
                          open.metric.better === "higher" ? open.p90 : open.p10,
                        ],
                        [
                          "Best quarter begins at",
                          open.metric.better === "higher" ? open.p75 : open.p25,
                        ],
                        ["Median", open.median],
                        ["Mean", open.mean],
                        [
                          "Worst quarter begins at",
                          open.metric.better === "higher" ? open.p25 : open.p75,
                        ],
                        [
                          "Worst tenth begins at",
                          open.metric.better === "higher" ? open.p10 : open.p90,
                        ],
                        ["Standard deviation", open.sd],
                      ] as [string | null, number][]
                    ).map(([label, v]) => {
                      if (!label) return null;
                      const text = open.metric.better
                        ? label
                        : ({
                            "Best tenth begins at": "10th percentile",
                            "Best quarter begins at": "25th percentile",
                            "Worst quarter begins at": "75th percentile",
                            "Worst tenth begins at": "90th percentile",
                          }[label] ?? label);
                      return (
                        <tr key={label} className="border-b last:border-0">
                          <th scope="row" className="py-1.5 text-left font-normal">
                            {text}
                          </th>
                          <td
                            className={`text-right ${label === "This ACO" ? "font-semibold text-accent" : "text-ink"}`}
                          >
                            {show(open.metric, v)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <HoldsUp
                  rows={comparisons[shown]}
                  basis={basis}
                  judged={open.metric.better !== null}
                />
                <p className="mt-4 text-footer text-subtle">
                  {open.peers.length} peers.{" "}
                  {open.adjusted
                    ? `Adjusted by ${proof[shown]!.model}, which explains ${Math.round(proof[shown]!.r2! * 100)}% of the spread between ACOs it has never seen.`
                    : basis === "modeled" && proof[shown]
                      ? proof[shown].model
                        ? "As published: this ACO lacks an input or serves people unlike any other's."
                        : "As published: no model passed."
                      : "As published."}{" "}
                  {open.range && "Ranges are 80%, from this ACO's own sampling and model error. "}
                  Source: CMS results_{year}.csv, PY{year} ({open.metric.field}).
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      <Opportunity {...scenario} standings={standings} peerCount={peers.length} />
    </>
  );
}

function HoldsUp({
  rows,
  basis,
  judged,
}: {
  rows: ReturnType<typeof compareAll>;
  basis: Basis;
  judged: boolean;
}) {
  const ends = spread(rows);
  if (!ends) return null;
  const agrees = ends.high - ends.low <= DISAGREE;
  return (
    <div className="mt-5 rounded-md bg-slot p-4">
      <p className="text-sm font-semibold text-ink">
        {agrees ? "Holds up" : "Depends on the comparison"}:{" "}
        {ordinal(ends.low) === ordinal(ends.high)
          ? ordinal(ends.low)
          : `${ordinal(ends.low)} to ${ordinal(ends.high)}`}{" "}
        percentile
      </p>
      <table className="mt-2 w-full text-sm tabular-nums">
        <caption className="sr-only">Percentile on each way of comparing</caption>
        <tbody>
          {rows.map(({ basis: b, standing: s }) => (
            <tr key={b} className={b === basis ? "font-semibold text-ink" : ""}>
              <th scope="row" className={`py-1 text-left ${b === basis ? "" : "font-normal"}`}>
                {BASES.find((x) => x.key === b)!.label}
              </th>
              <td className="text-right">
                {s
                  ? judged
                    ? ordinal(s.percentile)
                    : `above ${Math.round(s.percentile)}%`
                  : b === "modeled"
                    ? "no model"
                    : "too few"}
              </td>
              <td className="w-24 text-right text-footer font-normal text-subtle">
                {s?.range && `${Math.floor(s.range.low)} to ${Math.floor(s.range.high)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Proof that the closest ACOs really are close. */
function Balance({ me, peers, rows }: { me: Row; peers: Row[]; rows: Row[] }) {
  const mean = (group: Row[], i: number) => {
    const v = group.flatMap((r) => r.composition?.[i] ?? []);
    return v.reduce((t, x) => t + x, 0) / v.length;
  };
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer font-semibold text-accent">How similar are they?</summary>
      <div className="relative overflow-x-auto">
        <table className="mt-3 w-full max-w-2xl tabular-nums">
          <thead>
            <tr className="border-b text-right text-footer text-muted-foreground">
              <th scope="col" className="py-2 text-left">
                Share of people
              </th>
              <th scope="col">This ACO</th>
              <th scope="col">Its {peers.length}</th>
              <th scope="col">All ACOs</th>
            </tr>
          </thead>
          <tbody>
            {COMPOSITION.map((c, i) => (
              <tr key={c.key} className="border-b text-right">
                <th scope="row" className="py-1.5 text-left font-normal">
                  {c.label}
                </th>
                <td className="font-semibold text-ink">{percentText(me.composition![i]!)}</td>
                <td>{percentText(mean(peers, i))}</td>
                <td>{percentText(mean(rows, i))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
