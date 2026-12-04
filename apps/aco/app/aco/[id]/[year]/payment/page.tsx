import { notFound } from "next/navigation";
import { calculatePayment, type PaymentResult } from "@dwl/mssp-rules";
import { Bars, type Bar } from "@/components/bars";
import { Section } from "@/components/section";
import { Term } from "@/components/term";
import { engineMatches, scenarioBaseline } from "@/lib/baseline";
import { compactDollars, dollars, percent, signed } from "@/lib/format";
import { RULE_TEXT } from "@/lib/payment-text";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(props, "Payment", "How its savings turned into what it was paid, step by step.");

function waterfall(r: PaymentResult): Bar[] {
  const bar = (label: string, value: number, muted = true): Bar => ({
    label,
    value,
    muted,
    text: signed(compactDollars(value), muted ? value : 0),
  });
  const bars = [
    bar(r.gross < 0 ? "Went over target by" : "Came in under target by", r.gross, false),
  ];
  const kept = r.gross - r.shared;
  if (Math.round(kept)) bars.push(bar("Medicare's share", -kept));
  if (r.sequestration) bars.push(bar("2% federal cut", -r.sequestration));
  if (r.limited) bars.push(bar("Program cap", r.netSavings < 0 ? r.limited : -r.limited));
  if (r.disasterRelief) bars.push(bar("Disaster relief", r.disasterRelief));
  bars.push(bar(r.netSavings < 0 ? "Owed back" : "Paid to the ACO", r.netSavings, false));
  return bars;
}

export default async function PaymentTab(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const baseline = scenarioBaseline(aco);
  const engine = calculatePayment(baseline.payment);
  const matches = engineMatches(aco.earned_savings_loss, engine.netSavings);
  const flex = aco.earned_savings_loss_flex;
  const share = aco.final_sharing_rate;

  return (
    <>
      <div className="grid max-w-4xl gap-4 sm:grid-cols-3">
        <Step
          label={<Term k="benchmark">Spending target</Term>}
          value={dollars(aco.benchmark_total)}
        />
        <Step label="Actual spending" value={dollars(aco.expenditure_total)} />
        <Step
          label={<Term k="msr">Bar to clear</Term>}
          value={percent(aco.minimum_savings_rate, 2)}
          note={`It came in ${percent(Math.abs(aco.savings_rate))} ${aco.savings_rate < 0 ? "over" : "under"}.`}
        />
      </div>

      <Section
        title="From savings to what the ACO was paid"
        intro={
          matches
            ? `${RULE_TEXT[engine.rule]}${share ? ` Its share of savings was ${percent(share, 0)}.` : ""}`
            : undefined
        }
        source={`CMS ${aco.source_file}, PY${year} (ABtotBnchmk, ABtotExp, MinSavPerc, FinalShareRate, FinalLossRate, DisAdj, EarnSaveLoss).`}
      >
        {matches ? (
          <Bars label="Payment steps" bars={waterfall(engine)} />
        ) : (
          <p className="max-w-3xl rounded-card border p-4">
            CMS reports {dollars(aco.earned_savings_loss)}. My copy of the payment rules gets{" "}
            {dollars(engine.netSavings)}, so I don&apos;t show the steps.{" "}
            {aco.mid_year_termination
              ? "This ACO left partway through the year, which the rules engine doesn't handle."
              : "The likely cause is a cap on losses tied to the ACO's own revenue, which CMS doesn't publish."}
          </p>
        )}
        {typeof flex === "number" && (
          <p className="mt-4 max-w-3xl text-footer text-subtle">
            This ACO is in PC Flex, a payment option for primary care. Settled that way it was paid{" "}
            {dollars(flex)} (EarnSaveLoss_FLEX). Everything here uses the standard figure.
          </p>
        )}
      </Section>
    </>
  );
}

function Step({ label, value, note }: { label: React.ReactNode; value: string; note?: string }) {
  return (
    <div className="rounded-card border p-5">
      <p className="text-link font-medium text-ink">{label}</p>
      <p className="mt-1 font-serif text-2xl text-ink tabular-nums">{value}</p>
      {note && <p className="mt-1 text-footer text-muted-foreground">{note}</p>}
    </div>
  );
}
