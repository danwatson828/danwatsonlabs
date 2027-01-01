import type { Metadata } from "next";
import Link from "next/link";
import { mainPiece } from "@/components/compare-sources";
import { DotRows } from "@/components/dot-rows";
import { Section } from "@/components/section";
import { WithToc } from "@/components/toc";
import { YearSwitch } from "@/components/year-switch";
import { ordinal } from "@/lib/performance";
import { acoHref } from "@/lib/routes";
import { pieceLabel, signedPoints, twoPlaces } from "@/lib/sources";
import {
  programSources,
  SOURCE_YEARS,
  sourcesRows,
  yearOverYear,
  YOY_YEARS,
  type ProgramYoY,
  type SourcesRow,
} from "@/lib/sources-data";
import { YEARS, type Year } from "@/lib/types";

export const metadata: Metadata = {
  title: "Where savings come from",
  description:
    "Each ACO's savings split into CMS's benchmark pieces: its own trended past, its regional or prior-savings adjustment, and risk score change. Which piece separates the top savers. CMS public data, PY2022–25.",
};

const share = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v * 100)}%`);
const pts = signedPoints;
const rate = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(1)}%`;
const two = twoPlaces;
/** Points without a sign, for sentences that say the direction in words. */
const size = (v: number) => Math.abs(v * 100).toFixed(1);
const range = (s: { low: number | null; high: number | null }) =>
  s.low === null || s.high === null ? "" : `${share(s.low)} to ${share(s.high)}`;
const WIDE = "hidden md:table-cell";

/** Two kinds of top saver: a target far above its patients' risk, or far below it. */
type Kind = "rich" | "lean" | "typical";
const kindOf = (r: SourcesRow): Kind => {
  const t = r.percentiles.targetPerExpected;
  return t === undefined ? "typical" : t >= 80 ? "rich" : t <= 30 ? "lean" : "typical";
};
const KIND_TEXT: Record<Kind, string> = {
  rich: "High target for its patients' risk",
  lean: "Low target, lower spending",
  typical: "Typical target for its patients' risk",
};

const PIECES = [
  { key: "share_own", label: "Spending against its own past" },
  { key: "share_adjustment", label: "Adjustment (regional or prior savings)" },
  { key: "share_risk", label: "Change in risk scores" },
] as const;

const USE = [
  { key: "admissions", label: "Hospital admissions" },
  { key: "snf_discharges", label: "Nursing-facility stays" },
  { key: "ed_visits", label: "ER visits" },
  { key: "target_per_expected", label: "Target per expected dollar" },
  { key: "spend_per_expected", label: "Spending per expected dollar" },
] as const;

export default async function SavingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  // Opens on the latest year most ACOs could be split in; PY2025 is there to pick, with its caveat.
  const full = SOURCE_YEARS.find((y) => {
    const s = programSources(y);
    return s && s.pieces.n >= s.acos * 0.8;
  });
  const year: Year = SOURCE_YEARS.find((y) => String(y) === query.year) ?? full ?? SOURCE_YEARS[0]!;
  const p = programSources(year)!;
  const rows = sourcesRows(year);
  const top = [...rows].sort((a, b) => b.rate - a.rate).slice(0, 10);
  const rich = top.filter((r) => kindOf(r) === "rich");
  const lean = top.filter((r) => kindOf(r) === "lean");
  const richHeavy = rich.filter((r) => (r.percentiles.admissions ?? 0) >= 75);
  const byOwn = top.filter((r) => {
    const m = mainPiece(r);
    return m && (m.key === "own" || m.key === "rest");
  });
  // What the benchmark rules added for the lean savers: adjustment plus risk change, in points.
  const helped = lean.map((r) => (r.points.adjustment ?? 0) + (r.points.risk ?? 0));
  const q2 = p.top_quarter.pieces;
  const own = p.pieces.shares.share_own;
  const tpe = p.use.target_per_expected;
  const spe = p.use.spend_per_expected;
  const within = p.money_or_spending.within_state;
  const all = p.money_or_spending.all;
  const partial = p.pieces.n < p.acos * 0.8;
  // Part 4 is about pairs of years, so it shows every pair whatever year is picked.
  const yoy = YOY_YEARS.map((y) => ({ year: y, q: yearOverYear(y)! }));
  const renewals = yoy.filter(
    (
      y,
    ): y is {
      year: Year;
      q: ProgramYoY & { new_agreement: NonNullable<ProgramYoY["new_agreement"]> };
    } => y.q.new_agreement !== null,
  );
  const lastRenewal = [...renewals].sort((a, b) => b.year - a.year)[0];
  const stays = yoy.map((y) => Math.round(y.q.stay_on_top.share * 100));

  const headlines = [
    {
      big: share(own?.share),
      text: `of the spread in savings rates in ${year} comes from spending against each ACO's own trended past${partial ? ` (the ${p.pieces.n} ACOs whose risk adjustment could be rebuilt)` : ""}.${(own?.share ?? 0) > 1 ? " Over 100%: risk score change pulled the other way." : ""}`,
    },
    {
      big: `${pts(q2.share_own!.top! - q2.share_own!.rest!)} pts`,
      text: `the top quarter's edge from its own past. Its adjustment adds ${pts(q2.share_adjustment!.top! - q2.share_adjustment!.rest!)} and risk score change ${pts(q2.share_risk!.top! - q2.share_risk!.rest!)}.`,
    },
    {
      big: tpe?.rho == null ? "–" : two(tpe.rho),
      text: "correlation between a target that's high for how sick the patients are and the savings rate. Spending for how sick they are matters far more.",
    },
    {
      big: `${rich.length} and ${lean.length}`,
      text: `of the ten biggest savers have targets far above (top fifth) and far below (bottom 30%) what their patients' risk scores predict.`,
    },
  ];

  return (
    <div className="page-container">
      <h1 className="max-w-3xl font-serif text-title text-ink">
        Most savings come from spending below an ACO&apos;s own past. Some top savers had an
        expensive past; others, a lean target.
      </h1>
      <p className="mt-4 max-w-3xl text-lead">
        CMS sets each ACO&apos;s spending target from its own spending in three base years, grown at
        Medicare&apos;s trend. Then it adds a regional or prior-savings adjustment and credit for a
        change in its patients&apos; risk scores. So every ACO&apos;s savings split exactly into
        those pieces. Across the program, adjustments and risk scores give the best savers a real
        but small edge; most of the gap is spending against their own past. Among the biggest
        savers, two kinds stand out. Some serve very sick patients, use more hospital care than
        almost anyone, and have targets far above what their risk scores predict: they save by
        cutting from an expensive past, and their adjustment and risk change usually add little or
        take money away. Others have lean targets for their patients&apos; risk and spend even less,
        usually with adjustments and risk change adding a few points.
      </p>

      <div className="mt-6">
        <YearSwitch
          links={YEARS.filter((y) => SOURCE_YEARS.includes(y)).map((y) => ({
            year: y,
            href: `/savings?year=${y}`,
          }))}
          current={year}
        />
      </div>

      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {headlines.map((h) => (
          <li key={h.text} className="rounded-card bg-accent-soft p-6">
            <p className="font-serif text-heading text-ink tabular-nums">{h.big}</p>
            <p className="mt-2 text-sm">{h.text}</p>
          </li>
        ))}
      </ul>

      <WithToc>
        <Section
          toc="Top savers"
          title={`The ten biggest savers in ${year}`}
          intro={[
            `${byOwn.length} of the ten save mostly against their own past.`,
            rich.length > 0 &&
              `${rich.length} ${rich.length === 1 ? "has a target" : "have targets"} above 80% of ACOs for how sick ${rich.length === 1 ? "its" : "their"} patients are${richHeavy.length ? `, and ${richHeavy.length === rich.length ? (rich.length === 1 ? "it admits" : "all of them admit") : `${richHeavy.length} of them admit`} more patients to hospital than three quarters of ACOs` : ""}.`,
            lean.length > 0 &&
              `${lean.length} ${lean.length === 1 ? "has a target" : "have targets"} in the bottom 30% for how sick ${lean.length === 1 ? "its" : "their"} patients are and ${lean.length === 1 ? "spends" : "spend"} even less; together, ${lean.length === 1 ? "its" : "their"} adjustment and risk change come to ${helped.length === 1 ? pts(helped[0]!) : `${pts(Math.min(...helped))} to ${pts(Math.max(...helped))}`} points.`,
            "Saving the most isn't the same as using the least care. Tap an ACO for its full breakdown.",
          ]
            .filter(Boolean)
            .join(" ")}
          method={
            <p>
              Pieces in points of the savings rate; they add up to it. Percentiles are the share of{" "}
              {year} ACOs below it. Expected cost is what ACOs nationally spend per unit of risk
              score in each enrollment type, times the ACO&apos;s own scores and mix. Where the risk
              adjustment can&apos;t be rebuilt, own past and risk change are one piece (marked *).
            </p>
          }
          source={`CMS results_${year}.csv, PY${year} (ABtotBnchmk, ABtotExp, HistBnchmk, RegAdj, PriorSavAdj, FinalAdjCat, CMS_HCC_RiskScore_*, Demog_RiskScore_*, RR_weight_*, Per_Capita_Exp_ALL_*, ADM).`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums md:min-w-[44rem]">
              <thead>
                <tr className="border-b text-left text-footer text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-normal">
                    ACO
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">
                    Saved
                  </th>
                  <th scope="col" className="py-2 pr-3 font-normal md:hidden">
                    Largest piece
                  </th>
                  <th scope="col" className={`py-2 pr-3 text-right font-normal ${WIDE}`}>
                    Own past
                  </th>
                  <th scope="col" className={`py-2 pr-3 text-right font-normal ${WIDE}`}>
                    Adjustment
                  </th>
                  <th scope="col" className={`py-2 pr-3 text-right font-normal ${WIDE}`}>
                    Risk change
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">
                    Target per expected $
                  </th>
                  <th scope="col" className={`py-2 pr-3 text-right font-normal ${WIDE}`}>
                    Risk score
                  </th>
                  <th scope="col" className={`py-2 text-right font-normal ${WIDE}`}>
                    Admissions
                  </th>
                </tr>
              </thead>
              <tbody>
                {top.map((r) => {
                  const m = mainPiece(r);
                  const pc = r.percentiles;
                  return (
                    <tr key={r.id} className="border-b align-top">
                      <th scope="row" className="py-3 pr-3 text-left font-medium">
                        <Link
                          href={acoHref(r.id, year, "benchmark")}
                          className="text-ink underline-offset-4 hover:underline"
                        >
                          {r.name}
                        </Link>
                        <span className="block text-footer font-normal text-subtle">
                          {r.states.join(", ") || "Area not published"} · {KIND_TEXT[kindOf(r)]}
                        </span>
                      </th>
                      <td className="py-3 pr-3 text-right font-semibold text-ink">
                        {rate(r.rate)}
                      </td>
                      <td className="py-3 pr-3 md:hidden">
                        {m ? (
                          <>
                            <span className="font-semibold text-ink">{pts(m.value)}</span>{" "}
                            <span className="text-footer">{pieceLabel(m.key, r.kind)}</span>
                          </>
                        ) : (
                          "–"
                        )}
                      </td>
                      <td className={`py-3 pr-3 text-right ${WIDE}`}>
                        {r.split
                          ? r.points.own === undefined
                            ? "–"
                            : pts(r.points.own)
                          : r.points.rest === undefined
                            ? "–"
                            : `${pts(r.points.rest)}*`}
                      </td>
                      <td className={`py-3 pr-3 text-right ${WIDE}`}>
                        {r.points.adjustment === undefined ? "–" : pts(r.points.adjustment)}
                      </td>
                      <td className={`py-3 pr-3 text-right ${WIDE}`}>
                        {r.split && r.points.risk !== undefined ? pts(r.points.risk) : "*"}
                      </td>
                      <td className="py-3 pr-3 text-right">
                        {r.targetPerExpected === null ? "–" : `$${r.targetPerExpected.toFixed(2)}`}
                        {pc.targetPerExpected !== undefined && (
                          <span className="block text-footer text-subtle">
                            {ordinal(pc.targetPerExpected)} pctl
                          </span>
                        )}
                      </td>
                      <td className={`py-3 pr-3 text-right ${WIDE}`}>
                        {r.hccPy === null ? "–" : r.hccPy.toFixed(2)}
                        {pc.hccPy !== undefined && (
                          <span className="block text-footer text-subtle">
                            {ordinal(pc.hccPy)} pctl
                          </span>
                        )}
                      </td>
                      <td className={`py-3 text-right ${WIDE}`}>
                        {Math.round(r.admissions).toLocaleString("en-US")}
                        {pc.admissions !== undefined && (
                          <span className="block text-footer text-subtle">
                            {ordinal(pc.admissions)} pctl
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>

        <Section
          toc="What explains the spread"
          title="Spending against their own past explains most of the spread, every year"
          intro={`How much of the difference in savings rates between ACOs comes from each piece. Adjustments and risk scores explain a tenth to a sixth each from 2022 to 2024. ${year === 2025 ? "In 2025 only the 135 ACOs whose agreements began in 2022 or 2023 could be split, and among them risk score change explains none of it." : ""}`}
          method={
            <>
              <p>
                Each share is the covariance of a piece with the savings rate over the variance of
                the savings rate, so the three add to 100%. A share can be negative when a piece
                works against the others. Ranges are 95%, from 1,000 bootstrap draws.
              </p>
              <p>
                ACOs get the three-piece split only if their totals reconcile, their risk scores are
                published, and the rebuilt risk ratio tightens the spread of CMS&apos;s update in
                their group. It failed for PY2025 agreements that began in 2024 and 2025.
              </p>
            </>
          }
          source="CMS results files, PY2022–25. Results: data/aco/model_results.json, savings_sources."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b text-left text-footer text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-normal">
                    Year
                  </th>
                  {PIECES.map((pc) => (
                    <th key={pc.key} scope="col" className="py-2 pr-3 text-right font-normal">
                      {pc.label}
                    </th>
                  ))}
                  <th scope="col" className={`py-2 text-right font-normal ${WIDE}`}>
                    ACOs split
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...SOURCE_YEARS].reverse().map((y) => {
                  const py = programSources(y)!;
                  return (
                    <tr
                      key={y}
                      className={`border-b align-top ${y === year ? "bg-accent-soft" : ""}`}
                    >
                      <th scope="row" className="py-3 pr-3 text-left font-semibold text-ink">
                        {y}
                      </th>
                      {PIECES.map((pc) => {
                        const s = py.pieces.shares[pc.key];
                        return (
                          <td key={pc.key} className="py-3 pr-3 text-right">
                            <span className="font-semibold text-ink">{share(s?.share)}</span>
                            {s && (
                              <span className="block text-footer text-muted-foreground">
                                {range(s)}
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className={`py-3 text-right ${WIDE}`}>
                        {py.pieces.n} of {py.acos}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>

        <Section
          toc="The top quarter"
          title={`What sets the top quarter apart, ${year}`}
          intro={`The ${p.top_quarter.n_top} ACOs that saved ${rate(p.top_quarter.cut)} or more, against the other ${p.top_quarter.n_rest}. Medians of each piece, in points of the savings rate.`}
          method={
            <p>
              Differences are top-quarter median less the rest&apos;s, with 95% ranges from 1,000
              bootstrap draws. &ldquo;Real&rdquo; means the range leaves out zero.
            </p>
          }
          source="CMS results files. Results: data/aco/model_results.json, savings_sources.top_quarter."
        >
          <ul className="grid gap-3 sm:grid-cols-3">
            {PIECES.map((pc) => {
              const q = q2[pc.key];
              if (!q || q.top === null || q.rest === null) return null;
              return (
                <li key={pc.key} className="rounded-card border p-4">
                  <p className="text-footer text-muted-foreground">{pc.label}</p>
                  <p className="mt-1 font-serif text-2xl text-ink tabular-nums">
                    {pts(q.top - q.rest)}{" "}
                    <span className="text-footer font-sans text-subtle">pts</span>
                  </p>
                  <p className="text-footer text-subtle">
                    Top {pts(q.top)} · rest {pts(q.rest)}.{" "}
                    {q.differs ? "A real difference." : "Not a real difference."}
                  </p>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section
          toc="Year over year"
          title="Top savers mostly stay on top. A new agreement trades past savings for a bigger adjustment."
          intro={[
            `Of each year's top quarter of savers, ${Math.min(...stays)}% to ${Math.max(...stays)}% are still in it the next year; chance alone would keep 25%.`,
            lastRenewal &&
              (() => {
                const { n_renew, pieces } = lastRenewal.q.new_agreement;
                const past = pieces.past.renew;
                const adj = pieces.adjustment.renew;
                return `A new agreement resets the target to recent spending. In ${lastRenewal.year}, the ${n_renew} ACOs that renewed ${past < 0 ? "lost" : "gained"} a median ${size(past)} points against their own past and ${adj < 0 ? "lost" : "gained"} ${size(adj)} in adjustment.`;
              })(),
            lastRenewal?.q.adjustment_after_saving?.rho != null &&
              `The ACOs that saved most the year before got the biggest adjustments (correlation ${two(lastRenewal.q.adjustment_after_saving.rho)}).`,
          ]
            .filter(Boolean)
            .join(" ")}
          method={
            <p>
              Pairs are ACOs in both years. Top quarter is by savings rate among those pairs, with
              95% ranges from 1,000 bootstrap draws. An ACO renews when its agreement start date
              changes. Changes are medians, in points of the target; &ldquo;own past&rdquo; includes
              risk score change. Renewing is a choice, and ACOs that left aren&apos;t here, so this
              describes the ones that stayed. PY2023 had 12 renewals, too few to report.
            </p>
          }
          source="CMS results files, PY2022–25 (Sav_rate, Current_Start_Date, HistBnchmk, RegAdj, PriorSavAdj, FinalAdjCat). Results: data/aco/model_results.json, savings_sources.year_over_year."
        >
          <DotRows
            label="Share of last year's top quarter still in it"
            rows={yoy.map(({ year: y, q }) => ({
              label: `${y - 1} → ${y}`,
              marks: [
                {
                  value: q.stay_on_top.share,
                  low: q.stay_on_top.low,
                  high: q.stay_on_top.high,
                  kind: "solid" as const,
                  name: `${y - 1} → ${y}`,
                },
              ],
            }))}
            min={0}
            max={1}
            format={(v) => share(v)}
            lines={[{ value: 0.25, label: "Chance" }]}
            legend={[{ kind: "solid", label: "Still in the top quarter, with its 95% range" }]}
          />
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {renewals.map(({ year: y, q }) => {
              const a = q.new_agreement;
              const after = q.adjustment_after_saving;
              const rows = [
                ["Savings against its own past", a.pieces.past],
                ["Adjustment", a.pieces.adjustment],
                ["Savings rate", a.pieces.rate],
              ] as const;
              return (
                <div key={y} className="rounded-card border p-4">
                  <p className="font-semibold text-ink">
                    New agreement in {y}{" "}
                    <span className="font-normal text-subtle">
                      ({a.n_renew} renewed, {a.n_continue} didn&apos;t)
                    </span>
                  </p>
                  <dl className="mt-2 text-footer tabular-nums">
                    <div className="flex justify-between gap-3 border-b py-2 text-subtle">
                      <dt>Median change from {y - 1}, points</dt>
                      <dd>Renewed · didn&apos;t</dd>
                    </div>
                    {rows.map(([label, c]) => (
                      <div key={label} className="flex justify-between gap-3 border-b py-2">
                        <dt>{label}</dt>
                        <dd className="font-semibold text-ink">
                          {pts(c.renew)} <span className="font-normal text-subtle">·</span>{" "}
                          <span className="font-normal">{pts(c.continue)}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-3 text-footer">
                    {a.costs_savings
                      ? `Renewing cost about ${size(a.pieces.rate.diff)} points of savings rate (range ${size(a.pieces.rate.high)} to ${size(a.pieces.rate.low)}).`
                      : "Whether renewing cost savings overall isn't clear: the range includes zero."}
                    {after?.rho != null &&
                      ` Saving more in ${y - 1} went with a bigger adjustment (correlation ${two(after.rho)}). ${after.types.regional ?? 0} got a regional adjustment (median ${pts(after.median_by_type.regional ?? 0)}) and ${after.types.prior_savings ?? 0} the prior-savings one (median ${pts(after.median_by_type.prior_savings ?? 0)}).`}
                  </p>
                </div>
              );
            })}
          </div>
        </Section>

        <Section
          toc="Money or thrift"
          title="Among ACOs in the same state, savers spend less for their patients. They don't get more money for them."
          intro={`Savings can come from a target that's high for how sick the patients are ("money") or from spending little for how sick they are ("thrift"). Among ACOs that serve one state, thrift explains ${share(within.shares.thrift.share)} of the spread in ${year} and money ${share(within.shares.money.share)}: a more generous target goes with spending more. Across all ACOs, ${all.main === "thrift" ? `thrift leads too (${share(all.shares.thrift.share)})` : `neither clears the other (money ${share(all.shares.money.share)}, thrift ${share(all.shares.thrift.share)})`}.`}
          method={
            <p>
              log(target ÷ spending) = log(target ÷ expected) − log(spending ÷ expected), with each
              share computed like the pieces above. Within state uses ACOs that serve one state, in
              states with at least three, after taking out each state&apos;s mean. Ranges are 95%
              from 1,000 draws. Expected cost uses national ACO costs, so it doesn&apos;t adjust for
              local prices: within state is the fairer read.
            </p>
          }
          source="CMS results files. Results: data/aco/model_results.json, savings_sources.money_or_spending."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["Within the same state", within],
                ["Across all ACOs", all],
              ] as const
            ).map(([label, m]) => (
              <div key={label} className="rounded-card border p-4">
                <p className="font-semibold text-ink">
                  {label} <span className="font-normal text-subtle">({m.n} ACOs)</span>
                </p>
                <dl className="mt-2 text-footer tabular-nums">
                  <div className="flex justify-between gap-3 border-b py-2">
                    <dt>Thrift (spending per expected $)</dt>
                    <dd className="font-semibold text-ink">
                      {share(m.shares.thrift.share)}{" "}
                      <span className="font-normal text-subtle">{range(m.shares.thrift)}</span>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2">
                    <dt>Money (target per expected $)</dt>
                    <dd className="font-semibold text-ink">
                      {share(m.shares.money.share)}{" "}
                      <span className="font-normal text-subtle">{range(m.shares.money)}</span>
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        </Section>

        <Section
          toc="Care use"
          title="Savers use a little less care. Spending for how sick their patients are matters more."
          intro={`Rank correlations with the savings rate in ${year}. Below zero, ACOs with more of it save less.${spe?.rho != null ? ` Spending per expected dollar is the strongest (${two(spe.rho)}).` : ""}${tpe?.rho != null ? ` Target per expected dollar ${Math.abs(tpe.rho) < 0.1 ? "barely moves with it" : tpe.rho > 0 ? "goes with saving more" : "goes with saving less"} (${two(tpe.rho)}).` : ""}`}
          method={
            <p>
              Spearman rank correlations, with 95% ranges from 1,000 bootstrap draws. Use rates are
              as CMS published them, per 1,000 person-years, with no adjustment for who an ACO
              serves.
            </p>
          }
          source={`CMS results_${year}.csv (Sav_rate, ADM, P_SNF_ADM, P_EDV_Vis). Results: data/aco/model_results.json, savings_sources.use.`}
        >
          <DotRows
            label="Rank correlation with the savings rate"
            rows={USE.flatMap((u) => {
              const c = p.use[u.key];
              return c?.rho == null
                ? []
                : [
                    {
                      label: u.label,
                      marks: [
                        {
                          value: c.rho,
                          low: c.low ?? undefined,
                          high: c.high ?? undefined,
                          kind: "solid" as const,
                          name: u.label,
                        },
                      ],
                    },
                  ];
            })}
            min={-0.6}
            max={0.6}
            format={two}
            lines={[{ value: 0, label: "0" }]}
            legend={[{ kind: "solid", label: "Correlation, with its 95% range" }]}
          />
        </Section>
      </WithToc>

      <p className="mt-12 max-w-3xl text-footer text-subtle">
        The pieces are accounting inside CMS&apos;s formula, not causes. Better care, healthier
        patients, regression to the mean and the luck of the base years all land in &ldquo;own
        past&rdquo;. The risk ratio is rebuilt from published scores, taken as already renormalized.
        Method, checks and every result: docs/methods/aco-savings-sources.md.
      </p>
    </div>
  );
}
