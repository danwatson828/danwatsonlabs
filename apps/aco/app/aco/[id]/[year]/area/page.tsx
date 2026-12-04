import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketPanels } from "@/components/market";
import { Section } from "@/components/section";
import { marketOf, models } from "@/lib/data";
import { inSentence, percent } from "@/lib/format";
import { MARKET_FIELDS, NO_FIGURE, notShown } from "@/lib/market";
import { load, tabMetadata, type AcoParams } from "../load";

export const generateStaticParams = () => [];
export const generateMetadata = (props: AcoParams) =>
  tabMetadata(
    props,
    "Its area",
    "Its own hospital and nursing-facility use beside the counties it serves.",
  );

export default async function AreaTab(props: AcoParams) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const market = marketOf(aco.aco_id, year);
  const left = notShown(models.market.measures, market.marketYear < year);

  return (
    <Section
      title="Is it the ACO, or where it is?"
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
            keys={market.keys}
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
            its counties, so each county figure partly reflects the ACO itself. ACOs past the end of
            a scale are drawn at the edge.{" "}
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
  );
}
