import { notFound } from "next/navigation";
import { RenewalPlanner } from "@/components/renewal-planner";
import { Section } from "@/components/section";
import { history } from "@/lib/data";
import { percent, trackName } from "@/lib/format";
import { renewalOf, type RenewalFile } from "@/lib/renewal";
import file from "../../../../../../../data/aco/renewal.json";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(props, "Next contract", "What each contract it could sign next would pay.");

export default async function NextContract(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const past = history(found.aco.aco_id);
  const renewal = renewalOf(past, file as RenewalFile);
  if (!renewal) {
    return (
      <p className="max-w-3xl rounded-card border p-4">
        This ACO has no full-year results for 2025, so there&apos;s nothing recent to price its next
        contract from.
      </p>
    );
  }
  const now = past.find((r) => r.performance_year === 2025)!;
  const ahead = renewal.year - 2025;
  const model = file.models[`new_${ahead}` as keyof typeof file.models];
  const same = file.models[`same_${ahead}` as keyof typeof file.models];

  return (
    <Section
      title={`What each choice would pay in ${renewal.year}`}
      intro={
        <>
          {renewal.over
            ? `Its agreement ran out on ${renewal.ends}. These were its choices for 2027.`
            : `Its agreement runs to ${renewal.ends}. A new one can start January 1, ${renewal.year}.`}{" "}
          Figures start from its 2025 results: {percent(Math.abs(now.savings_rate))}{" "}
          {now.savings_rate < 0 ? "over" : "under"} its target in {trackName(now.track)}.
        </>
      }
      method={
        <>
          <p>
            A new agreement resets the target to recent spending. In {model.pairs} past cases, ACOs
            kept about {percent(model.slope, 0)} of their savings rate after signing one, against{" "}
            {percent(same.slope, 0)} for {same.pairs} that carried on, both plus about two points.
            {ahead === 3 ? " Those are three-year gaps, like 2025 to 2028." : ""}
          </p>
          <p>
            Predicting each year from the others, {percent(model.test.in_range, 0)} of results
            landed in the range meant to hold 80%. {percent(model.test.over_target, 0)} finished
            over target, against {percent(model.test.over_target_said, 0)} predicted. ACOs that quit
            aren&apos;t counted, so the real chance of a loss is probably higher.
          </p>
          <p>
            The rough effect is CMS&apos;s 2027 change to what it adds to a new target: 75% of past
            savings, up from 50%, and in ENHANCED a smaller credit for spending less than the
            region. My version of the past-savings figure was close to CMS&apos;s own for only{" "}
            {percent(file.prior_savings.with_growth.close, 0)} of ACOs, so it&apos;s kept out of the
            averages.
          </p>
          <p>
            Not counted: credits for new doctors and patients, the new yearly trend, 2028&apos;s
            change to which patients count, and bonuses doctors can lose if the ACO leaves. Dollars
            are at its 2025 size and quality result. From 2027 a second agreement can&apos;t be one
            that skips losses, so those levels aren&apos;t offered.
          </p>
        </>
      }
      source={`CMS ${now.source_file}, PY2025; 2027 Physician Fee Schedule final rule (CMS-1848-F); 42 CFR 425.605, 425.610.`}
    >
      <RenewalPlanner key={found.aco.aco_id} renewal={renewal} />
    </Section>
  );
}
