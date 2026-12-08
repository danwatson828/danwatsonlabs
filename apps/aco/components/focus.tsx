import Link from "next/link";
import { focusHeadline, type FocusLever } from "@/lib/focus";
import { compactDollars, signed } from "@/lib/format";
import { PRICE_LABELS, type LocalMarket, type PriceKey } from "@/lib/market";

const shown = (l: FocusLever, v: number) =>
  l.format === "dollars"
    ? `$${Math.round(v).toLocaleString("en-US")}`
    : l.format === "days"
      ? v.toFixed(1)
      : Math.round(v).toLocaleString("en-US");

const VERDICT = {
  above: { text: "Above expected", className: "bg-low/10 text-low" },
  about: { text: "About expected", className: "bg-slot text-subtle" },
  below: { text: "Below expected", className: "bg-accent-soft text-ink" },
} as const;

const priceText = (p: number) => {
  const n = Math.round((p - 1) * 100);
  return Math.abs(n) <= 2
    ? "about the national level"
    : `${Math.abs(n)}% ${n > 0 ? "above" : "below"} national`;
};

/**
 * An ACO against ACOs with patients and a market like its own: where it uses more, what that costs
 * at its own prices, and what Medicare's prices are where its people live.
 */
export function Focus({
  levers,
  market,
  year,
  detailHref,
  opportunityHref,
  exploreHref,
  compact = false,
}: {
  levers: FocusLever[];
  market: LocalMarket;
  year: number;
  detailHref?: string;
  opportunityHref: string;
  /** Explore with this ACO marked, to see where it sits on any pair of measures. */
  exploreHref?: string;
  compact?: boolean;
}) {
  const prices = (Object.keys(PRICE_LABELS) as PriceKey[]).filter(
    (k) => market.prices[k] !== undefined,
  );
  const largest = Math.max(1, ...levers.map((l) => Math.abs(l.dollars)));
  const stale = market.marketYear < year;

  return (
    <div className="space-y-6">
      {levers.length ? (
        <p className="max-w-3xl text-lead text-ink">{focusHeadline(levers, compactDollars)}</p>
      ) : (
        <p className="max-w-3xl text-subtle">
          No expected rate for this ACO this year.{" "}
          {market.reason
            ? "It falls outside the ACOs the comparison was tested on, or its counties' figures aren't published."
            : "Its patients or its counties are too unlike other ACOs' for a fair one: further from their nearest matches than 97.5% of ACOs, or a market outside the middle 98%."}
        </p>
      )}

      <ul className="grid gap-3 md:grid-cols-2">
        {levers.map((l) => {
          const v = VERDICT[l.verdict];
          return (
            <li key={l.key} className="rounded-card border p-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold text-ink">{l.label}</h3>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-footer font-medium ${v.className}`}
                >
                  {v.text}
                </span>
              </div>
              <p className="mt-2 tabular-nums">
                <span className="font-serif text-2xl text-ink">{shown(l, l.rate)}</span>{" "}
                <span className="text-subtle">
                  {l.unit} · expected {shown(l, l.expected)} (
                  {signed(`${Math.round(l.gap * 100)}%`, l.gap).replace("-", "−")})
                </span>
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slot" aria-hidden="true">
                <div
                  className={`h-full rounded-full ${l.dollars > 0 ? "bg-low" : "bg-accent"}`}
                  style={{ width: `${(Math.abs(l.dollars) / largest) * 100}%` }}
                />
              </div>
              <p className="mt-2 text-sm text-ink tabular-nums">
                {l.verdict === "about"
                  ? "Within 5% of expected: closer than the model can tell apart."
                  : l.dollars > 0
                    ? `About ${compactDollars(l.dollars)} a year more than expected, ${l.costing}.`
                    : `About ${compactDollars(-l.dollars)} a year less than expected, ${l.costing}.`}
              </p>
              {!compact && l.verdict === "above" && (
                <p className="mt-2 text-footer text-subtle">Common ways in: {l.ways}</p>
              )}
            </li>
          );
        })}
      </ul>

      {prices.length > 0 && (
        <div className="rounded-card bg-slot p-4">
          <h3 className="text-sm font-semibold text-ink">
            Medicare&apos;s prices where its patients live{stale ? `, ${market.marketYear}` : ""}
          </h3>
          <p className="mt-1 text-footer text-subtle">
            What Medicare pays for the same care in its counties, against the country. Part of any
            spending gap is price, which an ACO can&apos;t change. Context only: nothing on this
            page is divided by it.
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
            {prices.map((k) => (
              <div key={k}>
                <dt className="text-footer text-subtle">{PRICE_LABELS[k]}</dt>
                <dd className="text-sm font-medium text-ink tabular-nums">
                  {priceText(market.prices[k]!)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
        <Link href={opportunityHref} className="text-accent underline-offset-4 hover:underline">
          Set these as targets and see what it would keep →
        </Link>
        {detailHref && (
          <Link href={detailHref} className="text-accent underline-offset-4 hover:underline">
            Its counties, measure by measure →
          </Link>
        )}
        {exploreHref && (
          <Link href={exploreHref} className="text-accent underline-offset-4 hover:underline">
            Where it sits among every ACO →
          </Link>
        )}
      </div>

      <p className="text-footer text-subtle">
        Expected: the rate typical of ACOs whose patients (age, sex, disability, kidney failure,
        dual status, nursing-home share) and counties are like its own, from fits that never saw
        this ACO. Tested before use and shown only where it passed: hospital stays, nursing-facility
        stays and days{stale ? " (days only for years with a county file)" : ""}, and outpatient
        spending.{" "}
        {stale
          ? `CMS hasn't published ${year}'s counties, so its ${market.marketYear} counties stand in. `
          : ""}
        A yardstick, not a judgment: a gap can come from sicker patients than the inputs capture.
        Dollars are at the ACO&apos;s own cost and overlap where levers do: fewer hospital stays
        mean fewer nursing-facility stays. Source: CMS results file, PY{year} (ADM, P_SNF_ADM,
        SNF_LOS, CapAnn_INP_All, CapAnn_SNF, CapAnn_OPD); CMS Medicare Geographic Variation by
        county and ACO Assigned Beneficiaries by County, {market.marketYear}.{" "}
        <Link href="/case-mix#market" className="underline underline-offset-4">
          Methods
        </Link>
      </p>
    </div>
  );
}
