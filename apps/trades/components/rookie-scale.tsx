"use client";

import { useMemo, useState } from "react";
import { LEAGUE_2026_27 as L, rookieCapHold, rookieContract, rookieScale } from "@dwl/cba-rules";
import { money } from "@/lib/format";

const SEASONS = ["2026-27", "2027-28", "2028-29", "2029-30"];
const NOTE = ["Guaranteed", "Guaranteed", "Team option", "Team option"];
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function RookieScaleTool() {
  const [pick, setPick] = useState(1);
  const [percent, setPercent] = useState(120);

  const { deal, scale, hold, total } = useMemo(() => {
    const deal = rookieContract(pick, L, percent);
    return {
      deal,
      scale: rookieScale(pick, L),
      hold: rookieCapHold(pick, L),
      total: deal.salaries.reduce((a, b) => a + b, 0),
    };
  }, [pick, percent]);

  return (
    <div className="flex flex-col gap-3">
      <p
        role="status"
        className="rounded-md border bg-accent-soft p-3 text-heading font-semibold md:p-4 text-ink"
      >
        The No. {pick} pick costs {money(deal.salaries[0])} this season and {money(total)} over
        four, if both team options are picked up.
      </p>

      <fieldset className="panel flex flex-col gap-4 p-3 md:p-4">
        <legend className="label float-left w-full">The pick</legend>
        <label className="flex flex-col gap-2 text-link text-muted-foreground">
          <span>
            Pick <span className="font-semibold text-ink">No. {pick}</span>
          </span>
          <input
            type="range"
            min={1}
            max={30}
            value={pick}
            onChange={(e) => setPick(Number(e.target.value))}
            className="accent-accent"
          />
        </label>
        <label className="flex flex-col gap-2 text-link text-muted-foreground">
          <span>
            Signed at <span className="font-semibold text-ink">{percent}%</span> of scale (80–120%;
            nearly every pick signs at 120%)
          </span>
          <input
            type="range"
            min={80}
            max={120}
            value={percent}
            onChange={(e) => setPercent(Number(e.target.value))}
            className="accent-accent"
          />
        </label>
      </fieldset>

      <ul className="flex flex-col panel divide-y">
        {deal.salaries.map((s, i) => (
          <li key={SEASONS[i]} className="flex items-baseline justify-between gap-3 p-4">
            <span className="flex flex-col">
              <span className="font-semibold text-ink">{SEASONS[i]}</span>
              <span className="text-footer text-muted-foreground">
                {NOTE[i]}
                {i === 3 && ` · ${scale.fourthYearPct}% over year 3`}
              </span>
            </span>
            <span className="tabular-nums text-ink">{dollars(s)}</span>
          </li>
        ))}
      </ul>

      <dl className="grid gap-4 sm:grid-cols-2">
        <div className="panel p-3 md:p-4">
          <dt className="text-link text-muted-foreground">Cap hold before he signs</dt>
          <dd className="text-heading font-semibold tabular-nums text-ink">{money(hold)}</dd>
          <dd className="text-footer text-muted-foreground">
            120% of his scale amount, from draft night (Art. VII §4(e)(1)).
          </dd>
        </div>
        <div className="panel p-3 md:p-4">
          <dt className="text-link text-muted-foreground">Qualifying offer after year 4</dt>
          <dd className="text-heading font-semibold tabular-nums text-ink">
            +{scale.qualifyingOfferPct}%
          </dd>
          <dd className="text-footer text-muted-foreground">
            Over his year-4 salary, to keep him as a restricted free agent (Exhibit B).
          </dd>
        </div>
      </dl>
    </div>
  );
}
