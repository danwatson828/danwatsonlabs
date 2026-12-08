import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { calculatePayment } from "@dwl/mssp-rules";
import { Fact, History } from "@/components/fact";
import { Focus } from "@/components/focus";
import { Scorecard } from "@/components/scorecard";
import { Term } from "@/components/term";
import { engineMatches, scenarioBaseline } from "@/lib/baseline";
import { careContext } from "@/lib/care-data";
import {
  acosIn,
  history,
  marketOf,
  performanceRows,
  qualityOf,
  seriesOf,
  upsideOf,
} from "@/lib/data";
import { focusLevers } from "@/lib/focus";
import { compactDollars, dollars, percent, signed } from "@/lib/format";
import { RULE_TEXT } from "@/lib/payment-text";
import { median } from "@/lib/peers";
import { choosePeers, DEFAULT_CRITERIA, metricOf, ordinal, standing } from "@/lib/performance";
import { acoHref, type AcoTab } from "@/lib/routes";
import { pieceLabel, piecesOf, pointsOf, signedPoints } from "@/lib/sources";
import { sourcesContext, type SourcesContext } from "@/lib/sources-data";
import type { AcoYear } from "@/lib/types";
import { load, type AcoParams } from "./load";

// Rendered on first visit, then cached: there are 1,883 of these.
export const generateStaticParams = () => [];

export async function generateMetadata(props: AcoParams): Promise<Metadata> {
  const found = await load(props);
  if (!found) return { title: "ACO not found" };
  const { aco, year } = found;
  const paid = aco.earned_savings_loss;
  const result =
    paid === 0
      ? "nothing paid or owed"
      : `${compactDollars(Math.abs(paid))} ${paid < 0 ? "owed back" : "paid to it"}`;
  return {
    title: `${aco.aco_name}, ${year}`,
    description: `${aco.aco_name} came in ${percent(aco.savings_rate)} under its Medicare spending target in ${year}, with ${result}. How it compares with similar ACOs, from CMS public data.`,
  };
}

/** Quality scores are built differently 2013–20, 2021–23 and from 2024, so a line can't cross. */
const regime = (period: string) => (period < "2021" ? 0 : period < "2024" ? 1 : 2);
const net = (r: AcoYear) => r.benchmark_minus_expenditure - r.earned_savings_loss;

export default async function Summary(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const id = aco.aco_id;
  const period = String(year);
  const perYear = (n: number) => dollars(n / aco.person_years);

  const all = performanceRows(year, id);
  const me = all.find((r) => r.id === id)!;
  const rank = aco.mid_year_termination
    ? null
    : standing(me, choosePeers(me, all, DEFAULT_CRITERIA), metricOf("savings_rate"));
  // Rank among that year's peers, for the savings-rate tip. Ranks carry across the 2024 rule change; rates don't.
  const ranks = history(id)
    .filter(
      (r) => r.performance_year >= 2022 && r.performance_year <= year && !r.mid_year_termination,
    )
    .flatMap((r) => {
      const rows = performanceRows(r.performance_year, id);
      const self = rows.find((x) => x.id === id);
      const s =
        self && standing(self, choosePeers(self, rows, DEFAULT_CRITERIA), metricOf("savings_rate"));
      return s ? [`${r.performance_year}: ${ordinal(s.percentile)}`] : [];
    });
  const typicalRate = median(acosIn(year).map((r) => r.savings_rate))!;
  const engine = calculatePayment(scenarioBaseline(aco).payment);
  const ruled = engineMatches(aco.earned_savings_loss, engine.netSavings);
  const up = upsideOf(aco, year);
  const measures = qualityOf(id, year).filter((m) => m.percentile !== null);
  const sorted = [...measures].sort((a, b) => b.percentile! - a.percentile!);
  const market = marketOf(id, year);
  const care = careContext(id, year);
  const sources = sourcesContext(id, year);

  const rates = seriesOf(id, "savings_rate", (r) => r.savings_rate);
  const earned = seriesOf(id, "earned", (r) => r.earned_savings_loss);
  const kept = seriesOf(id, "net", net);
  const quality = seriesOf(id, "quality", (r) => r.quality_score).filter(
    (p) => regime(p.period) === regime(period),
  );
  const shown = (pts: typeof rates) => pts.filter((p) => p.period <= period);

  const gross = aco.benchmark_minus_expenditure;
  const paid = aco.earned_savings_loss;
  const story = [
    `In ${year} it spent ${compactDollars(Math.abs(gross))} ${gross >= 0 ? "less" : "more"} than its spending target, a savings rate of ${percent(aco.savings_rate)}.`,
    rank &&
      `Among ${rank.peers.length} ACOs with a similar contract, the typical one saved ${percent(rank.median)}, so it ranks in the ${ordinal(rank.percentile)} percentile.`,
    paid > 0
      ? `Medicare paid it ${compactDollars(paid)} as its share, and kept ${compactDollars(net(aco))}.`
      : paid < 0
        ? `It owes Medicare ${compactDollars(-paid)} back.`
        : ruled
          ? RULE_TEXT[engine.rule]
          : "It was paid nothing.",
  ].filter(Boolean);

  const cards: { tab: AcoTab; title: string; text: string }[] = [
    {
      tab: "opportunity",
      title: "Opportunity",
      text: aco.mid_year_termination
        ? "It left partway through the year, so it isn't priced."
        : up === null
          ? "Set targets for hospital, nursing-facility and ER use, see what they're worth, and what the work would cost."
          : up.net < 1
            ? "It already matches its peers' top quarter on hospital and nursing-facility use. See what the next step would take."
            : `Matching its peers' top quarter on hospital, nursing-facility and ER use would be worth ${signed(compactDollars(up.net), up.net)} to it, mostly from ${metricOf(up.gaps[0]!.metric).label.toLowerCase()}. See what the work would cost.`,
    },
    {
      tab: "peers",
      title: "Peers",
      text: rank
        ? `Ranked against ${rank.peers.length} ACOs with a similar contract, on savings, use and quality.`
        : "It left partway through the year, so it isn't ranked.",
    },
    {
      tab: "payment",
      title: "Payment",
      text: ruled
        ? RULE_TEXT[engine.rule]
        : "CMS's figure and the rules engine disagree here, and the tab says why.",
    },
    {
      tab: "quality",
      title: "Quality",
      text:
        sorted.length === 0
          ? "CMS published no ranked measures for it this year."
          : `${sorted.length} measures ranked. Best: ${sorted[0]!.name.toLowerCase()} (${ordinal(sorted[0]!.percentile!)} percentile). Weakest: ${sorted.at(-1)!.name.toLowerCase()} (${ordinal(sorted.at(-1)!.percentile!)}).`,
    },
    {
      tab: "area",
      title: "Its market",
      text: market.reason
        ? "There's no county comparison for this ACO."
        : `Against ACOs with patients and a market like its own, and its counties on ${Object.keys(market.mine).length} measures.`,
    },
  ];

  return (
    <>
      <p className="max-w-3xl text-lead">{story.join(" ")}</p>

      <dl className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact
          value={percent(aco.savings_rate)}
          tone={aco.savings_rate < 0 ? "low" : "plain"}
          label={<Term k="savingsRate">Savings rate</Term>}
          context={
            rank
              ? `Typical peer: ${percent(median(rank.peers.map((p) => p.value))!)}. ${ordinal(rank.percentile)} percentile among ${rank.peers.length} with a similar contract`
              : `Typical ACO: ${percent(typicalRate)}`
          }
          history={
            <History
              title="Savings rate"
              points={shown(rates)}
              current={period}
              format={(n) => percent(n)}
              better="higher"
              zero
              note={`${ranks.length > 1 ? `Percentile among similar-contract peers, ${ranks.join(", ")}. ` : ""}Targets were set differently before 2024, so compare rank across that line, not the rate.`}
            />
          }
        />
        <Fact
          value={compactDollars(Math.abs(paid))}
          tone={paid < 0 ? "low" : "plain"}
          label={<Term k="earned">{paid < 0 ? "Owed back" : "Paid to the ACO"}</Term>}
          context={`${perYear(paid)} per person a year`}
          history={
            <History
              title="Paid to the ACO (negative is owed)"
              points={shown(earned)}
              current={period}
              format={compactDollars}
              better="higher"
              zero
            />
          }
        />
        <Fact
          value={compactDollars(net(aco))}
          tone={net(aco) < 0 ? "low" : "plain"}
          label={<Term k="medicareKept">Kept by Medicare</Term>}
          context={`${perYear(net(aco))} per person a year`}
          history={
            <History
              title="Kept by Medicare"
              points={shown(kept)}
              current={period}
              format={compactDollars}
              better="higher"
              zero
            />
          }
        />
        <Fact
          value={aco.quality_score.toFixed(1)}
          label={<Term k="qualityScore">Quality score</Term>}
          context={
            aco.met_quality_standard
              ? "Met the quality bar"
              : aco.met_alternative_standard
                ? "Missed the main bar, met the alternative"
                : "Missed the quality bar"
          }
          history={
            shown(quality).length > 1 ? (
              <History
                title="Quality score, out of 100"
                points={shown(quality)}
                current={period}
                format={(n) => n.toFixed(1)}
                better="higher"
                note="Only years scored the same way are shown."
              />
            ) : undefined
          }
        />
      </dl>
      <p className="mt-3 text-footer text-subtle">
        Source: CMS {aco.source_file}, PY{year} (BnchmkMinExp, Sav_rate, EarnSaveLoss, QualScore,
        Met_QPS, N_AB_Year_PY). Tap a number for its history; dashed lines are the typical ACO.
      </p>

      {sources && <HowItSaved ctx={sources} href={acoHref(id, year, "benchmark")} />}

      {!aco.mid_year_termination && (
        <section className="mt-14">
          <h2 className="font-serif text-heading text-ink">Against its own market</h2>
          <div className="mt-4">
            <Focus
              compact
              levers={focusLevers(aco, market.expected)}
              market={market}
              year={year}
              detailHref={acoHref(id, year, "area")}
              opportunityHref={acoHref(id, year, "opportunity")}
            />
          </div>
        </section>
      )}

      {care && (
        <Scorecard
          ctx={care}
          careHref={acoHref(id, year, "care")}
          peopleHref={acoHref(id, year, "peers")}
          assigned={aco.assigned_beneficiaries}
          target={aco.benchmark_total / aco.person_years}
          states={aco.service_area_states}
        />
      )}

      <h2 className="mt-14 font-serif text-heading text-ink">More on this ACO</h2>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <li key={c.tab}>
            <Link
              href={acoHref(id, year, c.tab)}
              className="group flex h-full flex-col rounded-card border p-5 transition-colors hover:border-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="flex items-center justify-between font-semibold text-ink">
                {c.title}
                <span
                  aria-hidden="true"
                  className="text-accent transition-transform group-hover:translate-x-1"
                >
                  →
                </span>
              </span>
              <span className="mt-2 text-sm">{c.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

const pctl = (p: number | null | undefined) => (p == null ? "" : `${ordinal(p)} percentile`);
const signedPct = (v: number) => `${signedPoints(v)}%`;

/** The summary's short answer to "how did it save": the headline, then where it sits on money and risk. */
function HowItSaved({ ctx, href }: { ctx: SourcesContext; href: string }) {
  const main = piecesOf(ctx.me)
    .map((p) => ({ p, v: pointsOf(ctx.me, p)! }))
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0];
  const at = (k: "targetPerExpected" | "hccPy" | "hccGrowth") => ctx.stats[k].all?.percentile;
  const { me } = ctx;
  const facts = [
    main && {
      label: "Largest piece",
      value: `${signedPoints(main.v)} pts`,
      note: pieceLabel(main.p, ctx.kind),
    },
    me.targetPerExpected !== null && {
      label: "Target per expected dollar",
      value: `$${me.targetPerExpected.toFixed(2)}`,
      note: pctl(at("targetPerExpected")),
    },
    me.hccPy !== null && {
      label: "Risk score",
      value: me.hccPy.toFixed(2),
      note: pctl(at("hccPy")),
    },
    me.hccGrowth !== null && {
      label: "Risk change since base years",
      value: signedPct(me.hccGrowth),
      note: pctl(at("hccGrowth")),
    },
  ].filter((f): f is { label: string; value: string; note: string } => !!f);
  return (
    <section className="mt-14">
      <h2 className="font-serif text-heading text-ink">How it saved</h2>
      <p className="mt-2 max-w-3xl">{ctx.headlines.all}</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {facts.map((f) => (
          <div key={f.label} className="rounded-card border p-4">
            <dt className="text-footer text-muted-foreground">{f.label}</dt>
            <dd className="mt-1 font-serif text-xl text-ink tabular-nums">{f.value}</dd>
            {f.note && <dd className="text-footer text-subtle">{f.note}</dd>}
          </div>
        ))}
      </dl>
      <p className="mt-3 text-footer text-subtle">
        Percentiles among all ACOs in {ctx.year}: the share below it.{" "}
        <Link href={href} className="font-semibold text-accent">
          Its target, adjustment and risk against similar ACOs →
        </Link>
      </p>
    </section>
  );
}
