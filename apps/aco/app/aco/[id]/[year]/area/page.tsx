import Link from "next/link";
import { notFound } from "next/navigation";
import { Focus } from "@/components/focus";
import { MarketPanels } from "@/components/market";
import { Section } from "@/components/section";
import { marketOf, models } from "@/lib/data";
import { inSentence, percent } from "@/lib/format";
import { focusLevers } from "@/lib/focus";
import { against, MARKET_FIELDS, MARKET_LABELS, NO_FIGURE, notShown, place } from "@/lib/market";
import { acoHref } from "@/lib/routes";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(
    props,
    "Its market",
    "Where it uses more care than ACOs with patients and a market like its own, what that costs, and its counties measure by measure.",
  );

export default async function AreaTab(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const market = marketOf(aco.aco_id, year);
  const left = notShown(models.market.measures, market.marketYear < year);
  const levers = focusLevers(aco, market.expected);
  const keys = market.keys.filter((k) => market.mine[k]);

  return (
    <>
      <Section
        title="Against its own market"
        intro="Not every ACO can look like the national best: hospitals, nursing facilities and habits differ by place. This sets each ACO beside ACOs whose patients and counties are like its own, then prices the gaps at its own cost."
      >
        <Focus
          levers={levers}
          market={market}
          year={year}
          opportunityHref={acoHref(aco.aco_id, year, "opportunity")}
          exploreHref={`/explore?year=${year}&id=${aco.aco_id}`}
        />
      </Section>
      {keys.length > 0 && (
        <Section
          title="Its counties, measure by measure"
          intro="Each figure against the typical ACO, beside the same figure for everyone on Original Medicare in the counties its patients live in, against the typical ACO's counties."
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="text-left text-subtle">
                <tr className="border-b">
                  <th className="py-2 pr-4 font-normal">Measure</th>
                  <th className="py-2 pr-4 font-normal">Its patients</th>
                  <th className="py-2 pr-4 font-normal">Its counties, {market.marketYear}</th>
                  <th className="py-2 font-normal">Together</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k} className="border-b last:border-0">
                    <td className="py-2 pr-4 font-medium text-ink">{MARKET_LABELS[k]}</td>
                    <td className="py-2 pr-4 tabular-nums">{against(market.mine[k]!.aco)}</td>
                    <td className="py-2 pr-4 tabular-nums">{against(market.mine[k]!.market)}</td>
                    <td className="py-2 text-subtle">{place(market.mine[k]!)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      <Section
        title="The ACO and its location, side by side"
        intro={
          market.reason
            ? "The data can't settle that, but for most ACOs it can put the two side by side."
            : "The data can't settle that, but it can put the two side by side. Each dot is an ACO. Higher up means its own patients use more care; further right means everyone on Original Medicare in its counties does. Both are measured against the typical ACO. Nothing on the other tabs is adjusted for this."
        }
        source={`CMS ${aco.source_file}, PY${year} (${market.keys.map((k) => MARKET_FIELDS[k]).join(", ")}). CMS Number of ACO Assigned Beneficiaries by County, ${market.marketYear}. CMS Medicare Geographic Variation by county, ${market.marketYear}.`}
      >
        {market.reason ? (
          <p className="max-w-3xl rounded-card border p-4">{NO_FIGURE[market.reason]}</p>
        ) : (
          <>
            {market.marketYear < year && (
              <p className="mb-8 max-w-3xl rounded-card bg-slot px-4 py-3">
                <strong className="text-ink">The county figures are a year older.</strong> CMS
                hasn&apos;t published {year} yet, so these are from {market.marketYear}.
              </p>
            )}
            <MarketPanels
              key={`${aco.aco_id}-${year}`}
              keys={keys}
              ids={market.ids}
              names={market.names}
              rates={market.rates}
              id={aco.aco_id}
              year={year}
              marketYear={market.marketYear}
            />
          </>
        )}
        <p className="mt-6 max-w-3xl text-footer text-subtle">
          {market.ownShare !== null && (
            <>
              Its own patients are {percent(market.ownShare, 0)} of everyone on Original Medicare in
              its counties, so each county figure partly reflects the ACO itself. ACOs past the end
              of a scale are drawn at the edge.{" "}
            </>
          )}
          Never shown: {left.failed.map(inSentence).join(" and ")}, which failed a test.{" "}
          {left.stale.length > 0 &&
            `Not shown for ${year}: ${left.stale.map(inSentence).join(" and ")}, where a year-old county figure isn't close enough. `}
          <Link
            href="/case-mix#market"
            className="font-semibold text-accent underline-offset-4 hover:underline"
          >
            See the tests, passed and failed
          </Link>
        </p>
      </Section>
    </>
  );
}
