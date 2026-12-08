import type { Metadata } from "next";
import Link from "next/link";
import { AcoSearch } from "@/components/aco-search";
import { CompareSources, compareSummary } from "@/components/compare-sources";
import { PercentileStrip } from "@/components/percentile-strip";
import { YearSwitch } from "@/components/year-switch";
import { Section } from "@/components/section";
import { scenarioBaseline } from "@/lib/baseline";
import { acosIn, caseMixOf, ED_COST, findAco, HEADLINE_MODEL, performanceRows } from "@/lib/data";
import { compactDollars, percent, signed, trackName } from "@/lib/format";
import { matchBest } from "@/lib/match";
import {
  COMPOSITION,
  DEFAULT_CRITERIA,
  METRICS,
  metricOf,
  peersOn,
  show,
  standing,
  type Criterion,
  type Metric,
  type Row,
} from "@/lib/performance";
import { acoHref, acosHref, compareHref } from "@/lib/routes";
import { sourcesRows } from "@/lib/sources-data";
import { YEARS, type AcoYear } from "@/lib/types";

export const metadata: Metadata = { title: "Compare ACOs" };

const AGAINST: { key: string; label: string; text: string; criteria: Criterion[] }[] = [
  {
    key: "country",
    label: "All ACOs",
    text: "every ACO that year, so all the columns use the same yardstick",
    criteria: [],
  },
  {
    key: "contract",
    label: "Similar contracts",
    text: "ACOs with a similar contract and size, so each column has its own peers",
    criteria: DEFAULT_CRITERIA,
  },
  {
    key: "patients",
    label: "Similar patients",
    text: "the 30 ACOs whose patients are most like its own, so each column has its own peers",
    criteria: [],
  },
];
const GROUPS = ["Results", "Use", "Where the money goes"] as const;
const lower = (label: string) => label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

/** Best value in the group, or null when neither direction is better or it's a tie. */
function bestOf(metric: Metric, rows: Row[]): string | null {
  if (!metric.better) return null;
  const have = rows.filter((r) => r.value[metric.key] !== null);
  const values = have.map((r) => r.value[metric.key]!);
  const top = metric.better === "higher" ? Math.max(...values) : Math.min(...values);
  const at = have.filter((r) => r.value[metric.key] === top);
  return at.length === 1 && have.length > 1 ? at[0]!.id : null;
}

/** One ACO's value on one measure: the figure, a visible "Best" tag, and its percentile. */
function Reading({
  metric,
  me,
  peers,
  top,
}: {
  metric: Metric;
  me: Row;
  peers: Row[];
  top: boolean;
}) {
  const raw = me.value[metric.key];
  const s = standing(me, peers, metric);
  return (
    <>
      <span className={`block font-semibold ${top ? "text-accent" : "text-ink"}`}>
        {raw === null ? "Not published" : show(metric, raw)}
        {top && <span className="ml-2 text-footer font-semibold uppercase">Best</span>}
      </span>
      {s ? (
        <PercentileStrip percentile={s.percentile} judged={metric.better !== null} words={false} />
      ) : (
        raw !== null && <span className="text-footer text-subtle">Too few peers</span>
      )}
    </>
  );
}

export default async function Compare({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const year = YEARS.find((y) => String(y) === query.year) ?? YEARS[0];
  const against = AGAINST.find((a) => a.key === query.against) ?? AGAINST[0]!;
  const ids = [...new Set(String(query.ids ?? "").split(","))].slice(0, 4);
  const acos = ids.flatMap((id) => findAco(id, year) ?? []);
  const missing = ids.filter((id) => id && !acos.some((a) => a.aco_id === id));

  const unfound = `${missing.join(", ")} ${missing.length === 1 ? "has" : "have"} no PY${year} results.`;

  if (acos.length < 2) {
    const base = `/compare?year=${year}&ids=`;
    const without = (id: string) =>
      base +
      acos
        .filter((a) => a.aco_id !== id)
        .map((a) => a.aco_id)
        .join(",");
    return (
      <div className="page-container">
        <h1 className="font-serif text-title text-ink">Compare ACOs</h1>
        <p className="mt-3 max-w-2xl text-lead">
          Pick two to four ACOs to see them side by side, ranked against the same kind of peers.
        </p>
        {missing.length > 0 && <p className="mt-4">{unfound}</p>}
        <div className="mt-6 max-w-xl">
          <AcoSearch
            key={`${year}-${ids.join(",")}`}
            acos={acosIn(year)
              .filter((a) => !ids.includes(a.aco_id))
              .map((a) => ({
                id: a.aco_id,
                name: a.aco_name,
                states: a.service_area_states?.join(", ") ?? "Area not published",
              }))}
            hrefBase={{ prefix: `${base}${acos.map((a) => `${a.aco_id},`).join("")}`, suffix: "" }}
            placeholder={acos.length ? "Add another ACO" : "Add an ACO by name or ID"}
          />
        </div>
        {acos.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-2">
            {acos.map((a) => (
              <li
                key={a.aco_id}
                className="flex items-center gap-2 rounded-full border bg-accent-soft py-1.5 pr-2 pl-4 text-footer font-medium text-ink"
              >
                {a.aco_name}
                <Link
                  href={without(a.aco_id)}
                  aria-label={`Remove ${a.aco_name}`}
                  className="rounded-full px-2 text-subtle hover:text-ink"
                >
                  ×
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-6">
          <YearSwitch
            links={YEARS.map((y) => ({ year: y, href: compareHref(ids.filter(Boolean), y) }))}
            current={year}
          />
        </div>
        <p className="mt-8 max-w-2xl text-footer text-subtle">
          You can also tick ACOs in{" "}
          <Link href={acosHref(year)} className="font-semibold text-accent">
            the full list
          </Link>
          , or press Compare on any ACO&apos;s page.
        </p>
      </div>
    );
  }

  const columns = acos.map((aco) => {
    const all = performanceRows(year, aco.aco_id);
    const me = all.find((r) => r.id === aco.aco_id)!;
    const mine = caseMixOf(aco.aco_id, year);
    const basis = against.key === "patients" ? "patients" : "contract";
    const peers = peersOn(basis, me, all, against.criteria, mine);
    return { aco, me, mine, peers };
  });
  // A partial year is neither ranked best, priced, nor held up as a target.
  const full = columns.filter((c) => !c.aco.mid_year_termination);
  const rows = full.map((c) => c.me);
  const best = Object.fromEntries(METRICS.map((m) => [m.key, bestOf(m, rows)]));
  const wins = (id: string) =>
    METRICS.filter(
      (m) => m.key !== "spend_total" && best[m.key] === id && m.group !== "Where the money goes",
    );

  const cohort = (a: AcoYear) => (a.current_start_date >= "2024-01-01" ? "new" : "old");
  const caveats = [
    new Set(acos.map(cohort)).size > 1 &&
      "some contracts began before 2024 and follow different rules for targets and risk scores",
    new Set(acos.map((a) => a.track)).size > 1 &&
      "tracks differ, so sharing rates and limits differ",
    acos.some((a) => a.mid_year_termination) && "one left the program mid-year",
  ].filter(Boolean);

  const pairs = columns.flatMap((a, i) =>
    columns.slice(i + 1).map((b) => ({
      a: a.aco.aco_name,
      b: b.aco.aco_name,
      near:
        (a.mine.similar?.includes(b.aco.aco_id) ?? false) ||
        (b.mine.similar?.includes(a.aco.aco_id) ?? false),
    })),
  );
  const near = pairs.filter((p) => p.near).length;
  const alike =
    pairs.length === 1
      ? near === 1
        ? "Yes. At least one is among the other's 30 closest matches on these shares."
        : "Not really. Neither is among the other's 30 closest matches on these shares."
      : near === 0
        ? "Not really. None of them is among another's 30 closest matches on these shares."
        : `${near === pairs.length ? "Yes" : "Some do"}. ${near} of ${pairs.length} pairs are among each other's 30 closest matches on these shares.`;

  const matches = full.map((c) => ({
    ...c,
    match: matchBest(c.me, rows, scenarioBaseline(c.aco), ED_COST, HEADLINE_MODEL),
  }));
  const href = (key: string) =>
    `/compare?year=${year}&ids=${acos.map((a) => a.aco_id).join(",")}&against=${key}`;
  const sourceById = new Map(sourcesRows(year).map((r) => [r.id, r]));
  const saved = full.flatMap((c) => sourceById.get(c.aco.aco_id) ?? []);
  const names = Object.fromEntries(acos.map((a) => [a.aco_id, a.aco_name]));
  const cell = "py-3 pl-5 align-top";

  return (
    <div className="page-container">
      <Link
        href={acosHref(year)}
        className="text-link font-semibold text-accent underline-offset-4 hover:underline"
      >
        ← All ACOs, {year}
      </Link>
      <h1 className="mt-4 font-serif text-title text-ink">
        {acos.length} ACOs, side by side, PY{year}
      </h1>
      {missing.length > 0 && <p className="mt-4">{unfound}</p>}
      {caveats.length > 0 && (
        <p role="note" className="mt-5 max-w-3xl rounded-card border p-4">
          Not like for like: {caveats.join("; ")}.
        </p>
      )}

      <div
        className={`mt-8 grid gap-4 sm:grid-cols-2 ${columns.length === 3 ? "lg:grid-cols-3" : columns.length === 4 ? "lg:grid-cols-4" : ""}`}
      >
        {columns.map(({ aco }) => {
          const won = wins(aco.aco_id);
          return (
            <div key={aco.aco_id} className="rounded-card bg-accent-soft p-6">
              <Link
                href={acoHref(aco.aco_id, year)}
                className="font-semibold text-ink underline-offset-4 hover:underline"
              >
                {aco.aco_name}
              </Link>
              <p className="text-footer text-muted-foreground">
                {trackName(aco.track)} · {aco.revenue_category} revenue
              </p>
              <p className="mt-4 font-serif text-stat text-ink tabular-nums">
                {percent(aco.savings_rate)}
              </p>
              <p className="text-sm">
                savings rate,{" "}
                {aco.earned_savings_loss === 0
                  ? "nothing earned or owed"
                  : `${compactDollars(Math.abs(aco.earned_savings_loss))} ${aco.earned_savings_loss < 0 ? "owed" : "earned"}`}
              </p>
              <p className="mt-3 text-sm">
                {aco.mid_year_termination
                  ? "Left mid-year, so it isn't ranked against the others."
                  : won.length === 0
                    ? "Best of the group on none of the results or use measures."
                    : `Best of the group on ${won.length}: ${won.map((m) => lower(m.label)).join(", ")}.`}
              </p>
            </div>
          );
        })}
      </div>

      <Section
        title="Where each one stands"
        intro={`Each is ranked against ${against.text}, where 100 is best. Rates are as CMS published them, and the best of the group is marked Best.`}
        source={`CMS results_${year}.csv, PY${year} (${METRICS.map((m) => m.field).join(", ")}).`}
      >
        <nav aria-label="Compare against" className="mb-6">
          <ul className="flex flex-wrap gap-2">
            {AGAINST.map((a) => (
              <li key={a.key}>
                <Link
                  href={href(a.key)}
                  scroll={false}
                  aria-current={a.key === against.key ? "true" : undefined}
                  className="inline-block rounded-full border px-4 py-1.5 text-footer font-semibold text-muted-foreground hover:text-ink aria-[current=true]:border-accent aria-[current=true]:bg-accent aria-[current=true]:text-accent-foreground"
                >
                  {a.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <ul className="space-y-4 md:hidden">
          {columns.map(({ aco, me, peers }) => (
            <li key={aco.aco_id} className="rounded-card border p-4 text-sm tabular-nums">
              <p className="font-semibold text-ink">{aco.aco_name}</p>
              <p className="text-footer text-subtle">
                {peers.length === 0 ? "no fair match" : `${peers.length} peers`}
              </p>
              {GROUPS.map((g) => (
                <section key={g} className="mt-4">
                  <h3 className="text-link font-semibold text-ink">{g}</h3>
                  <dl>
                    {METRICS.filter((m) => m.group === g).map((m) => (
                      <div key={m.key} className="border-b py-3">
                        <dt className="font-medium text-ink">
                          {m.label}
                          <span className="block text-footer font-normal text-subtle">
                            {m.unit}
                          </span>
                        </dt>
                        <dd className="mt-1">
                          <Reading
                            metric={m}
                            me={me}
                            peers={peers}
                            top={best[m.key] === aco.aco_id}
                          />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </li>
          ))}
        </ul>
        <div className="relative hidden overflow-x-auto md:block">
          <table
            className={`w-full text-sm tabular-nums ${columns.length > 2 ? "min-w-[60rem]" : "min-w-[42rem]"}`}
          >
            <thead>
              <tr className="border-b text-left">
                <th scope="col" className="w-40 py-2 text-footer text-muted-foreground">
                  Measure
                </th>
                {columns.map(({ aco, peers }) => (
                  <th key={aco.aco_id} scope="col" className="py-2 pl-5 align-bottom text-ink">
                    {aco.aco_name}
                    <span className="block text-footer font-normal text-subtle">
                      {peers.length === 0 ? "no fair match" : `${peers.length} peers`}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            {GROUPS.map((g) => (
              <tbody key={g}>
                <tr>
                  <th
                    colSpan={columns.length + 1}
                    scope="rowgroup"
                    className="pt-6 pb-1 text-left text-link font-semibold text-ink"
                  >
                    {g}
                  </th>
                </tr>
                {METRICS.filter((m) => m.group === g).map((m) => (
                  <tr key={m.key} className="border-b">
                    <th scope="row" className="py-3 text-left align-top font-medium text-ink">
                      {m.label}
                      <span className="block text-footer font-normal text-subtle">{m.unit}</span>
                    </th>
                    {columns.map(({ aco, me, peers }) => (
                      <td key={aco.aco_id} className={cell}>
                        <Reading
                          metric={m}
                          me={me}
                          peers={peers}
                          top={best[m.key] === aco.aco_id}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Section>

      {saved.length > 1 && (
        <Section
          title="How each one saved"
          intro={compareSummary(saved, (id) => names[id]!)}
          method={
            <p>
              Each savings rate splits exactly into the pieces of CMS&apos;s target: its own past
              spending grown at Medicare&apos;s trend, its adjustment, and its change in risk
              scores. Target and spending per expected dollar set each against what its patients
              would cost nationally for their risk scores and mix. Percentiles are among all {year}{" "}
              ACOs, the share below it; only the savings rate is scored.
            </p>
          }
          source={`CMS results_${year}.csv, PY${year} (ABtotBnchmk, ABtotExp, HistBnchmk, RegAdj, PriorSavAdj, FinalAdjCat, CMS_HCC_RiskScore_*, Demog_RiskScore_*, RR_weight_*, Per_Capita_Exp_ALL_*, ADM, P_EDV_Vis). Method: docs/methods/aco-savings-sources.md.`}
        >
          <CompareSources rows={saved} name={names} href={(id) => acoHref(id, year, "benchmark")} />
          <p className="mt-4 max-w-3xl text-footer text-subtle">
            Pieces are in points of the savings rate and add up to it. Where CMS&apos;s risk
            adjustment can&apos;t be rebuilt from the published scores (most PY2025 agreements that
            began in 2024 or 2025), own past and risk change are shown together.{" "}
            <Link href={`/savings?year=${year}`} className="font-semibold text-accent">
              Where savings come from, across every ACO →
            </Link>
          </p>
        </Section>
      )}

      <Section
        title="Do they serve similar people?"
        intro={`${alike} Where they differ, so will admissions, nursing-facility stays and ER visits, for reasons that aren't performance.`}
        source={`CMS results_${year}.csv, PY${year} (N_Ben_Age, N_Ben_Female, Perc_Dual, Perc_LTI, N_AB_Year by enrollment type).`}
      >
        <ul className="grid gap-4 sm:grid-cols-2 md:hidden">
          {columns.map(({ aco, me }) => (
            <li key={aco.aco_id} className="rounded-card border p-4 text-sm tabular-nums">
              <p className="font-semibold text-ink">{aco.aco_name}</p>
              <dl className="mt-2">
                {COMPOSITION.map((c, i) => (
                  <div key={c.key} className="flex justify-between gap-4 border-b py-2">
                    <dt>{c.label}</dt>
                    <dd className="font-medium text-ink">
                      {me.composition ? percent(me.composition[i]!) : "–"}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <div className="relative hidden overflow-x-auto md:block">
          <table className="w-full min-w-[40rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b text-right">
                <th scope="col" className="py-2 text-left text-footer text-muted-foreground">
                  Share of people
                </th>
                {columns.map(({ aco }) => (
                  <th key={aco.aco_id} scope="col" className="py-2 pl-4 text-ink">
                    {aco.aco_name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPOSITION.map((c, i) => (
                <tr key={c.key} className="border-b text-right">
                  <th scope="row" className="py-2 text-left font-normal">
                    {c.label}
                  </th>
                  {columns.map(({ aco, me }) => (
                    <td key={aco.aco_id} className="py-2 pl-4">
                      {me.composition ? percent(me.composition[i]!) : "–"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="What each could learn from the others"
        intro="How much more each would keep, after the payment rules, if it matched the best of this group on hospital admissions, nursing-facility stays and length of stay, and ER visits. I assume a quarter of the avoided spending comes back as other care, and I hold the spending target still, though targets tend to fall when admissions do. Not a forecast, and only as fair as their patients are alike."
        source={`CMS results_${year}.csv, PY${year} (ADM, P_SNF_ADM, SNF_LOS, P_EDV_Vis, P_EDV_Vis_HOSP, CapAnn_INP_All, CapAnn_SNF), run through the payment rules in packages/mssp-rules.`}
      >
        <ul className="grid gap-4 md:grid-cols-2">
          {matches.map(({ aco, me, match }) => (
            <li key={aco.aco_id} className="rounded-card border p-6">
              <p className="font-semibold text-ink">{aco.aco_name}</p>
              <p className="mt-2 font-serif text-stat text-ink tabular-nums">
                {match.gaps.length === 0
                  ? "Already best"
                  : signed(compactDollars(match.net), match.net)}
              </p>
              {match.gaps.length > 0 && (
                <ul className="mt-4 space-y-2 text-sm tabular-nums">
                  {match.gaps
                    .toSorted((a, b) => b.gross - a.gross)
                    .map((g) => {
                      const m = metricOf(g.metric);
                      return (
                        <li key={g.metric} className="border-t pt-2">
                          <span className="flex justify-between gap-4">
                            <span className="text-ink">{m.label}</span>
                            <span className="font-semibold text-ink">
                              {compactDollars(g.gross)} gross
                            </span>
                          </span>
                          <span className="text-footer text-subtle">
                            {show(m, me.value[g.metric]!)} → {show(m, g.best.value[g.metric]!)} (
                            {signed(percent(g.change, 0), g.change)}), set by {g.best.name}
                          </span>
                        </li>
                      );
                    })}
                </ul>
              )}
              {match.gaps.length > 0 && Math.abs(match.net) < 1 && (
                <p className="mt-3 text-footer text-muted-foreground">
                  The payment rules leave what it keeps unchanged.
                </p>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-4 max-w-3xl text-footer text-subtle">
          Gross is spend avoided by that lever alone; together they can differ, and the sharing
          rate, limits and minimum savings rate decide the net. ED is priced from how spend moved
          with visits across ACOs. Targets drawn from a full peer group are on each ACO&apos;s page.
        </p>
      </Section>
    </div>
  );
}
