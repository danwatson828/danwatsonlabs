"use client";

import {
  applyRiskCap,
  ENROLLMENT_TYPES,
  riskHeadroom,
  type EnrollmentType,
  type RiskProfile,
} from "@dwl/mssp-rules";
import { compactDollars, percent, signed } from "@/lib/format";

const TYPES: Record<EnrollmentType, string> = {
  esrd: "Kidney failure",
  dis: "Disabled",
  agdu: "65+, Medicare and Medicaid",
  agnd: "65+, Medicare only",
};

const growth = (r: number) => signed(percent(r - 1), r - 1);

/** Documented risk scores raised evenly across enrollment types. */
const raise = (p: RiskProfile, by: number): RiskProfile => ({
  ...p,
  hccPy: Object.fromEntries(
    ENROLLMENT_TYPES.map((k) => [k, p.hccPy[k] * (1 + by)]),
  ) as RiskProfile["hccPy"],
});

/**
 * The risk coding lever, held to the cap CMS applies to this ACO's agreement: 3 percent by
 * enrollment type for agreements from July 2019 to 2023, or demographic growth plus 3 points from
 * 2024. Spec v14 section 3.2.4. The slider stops where every type reaches its cap.
 */
export function RiskLever({
  profile,
  why,
  value,
  onChange,
  targetChange,
  year,
}: {
  profile: RiskProfile | undefined;
  /** Why there's no lever, when there isn't one. */
  why: string;
  value: number;
  onChange: (v: number) => void;
  /** Change in the spending target from this lever, from the engine. */
  targetChange: number;
  year: number;
}) {
  if (!profile) {
    return (
      <section className="mt-6 rounded-card border p-6 md:p-8" aria-labelledby="risk">
        <h3 id="risk" className="font-serif text-2xl text-ink">
          Risk coding
        </h3>
        <p className="mt-2 text-sm">{why}</p>
      </section>
    );
  }

  const now = applyRiskCap(profile);
  const then = applyRiskCap(raise(profile, value));
  const room = riskHeadroom(profile);
  // Whole tenths of a percent, rounded up so the end of the slider is always at the cap.
  const max = Math.ceil(room * 1000) / 10;
  const total = ENROLLMENT_TYPES.reduce((t, k) => t + profile.weights[k], 0);
  const cap = now.limit.agnd;
  const tips = profile.rule === "demographic" && !now.subject && then.subject;

  return (
    <section className="mt-6 rounded-card border p-6 md:p-8" aria-labelledby="risk">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 id="risk" className="font-serif text-2xl text-ink">
          Risk coding
        </h3>
        <span className="font-serif text-2xl text-ink tabular-nums" aria-live="polite">
          {value === 0
            ? "No change"
            : `${signed(compactDollars(targetChange), targetChange)} to the target`}
        </span>
      </div>
      <p className="mt-2 max-w-3xl text-sm">
        Recording every diagnosis a patient really has raises the spending target, not spending.
        It&apos;s about accurate records, so peers&apos; coding isn&apos;t a target to chase.{" "}
        {profile.rule === "pathways"
          ? "This ACO's agreement began between July 2019 and 2023, so each enrollment type's risk score can count for at most 3% more than in its third benchmark year. Falls aren't capped."
          : `This ACO's agreement began in 2024 or later. Its cap is its demographic risk growth across enrollment types (${growth(cap - 0.03)}) plus 3 points, ${growth(cap)}. The cap only applies once overall growth reaches it, and then every type above it is cut back to it.`}
      </p>

      {max === 0 ? (
        <p className="mt-4 text-sm font-medium text-ink">
          Every enrollment type is already at its cap, so more coding adds nothing to the target.
        </p>
      ) : (
        <label className="mt-5 block max-w-xl">
          <span className="flex justify-between gap-4 text-sm font-medium text-ink">
            Rise in documented risk scores, every type
            <output className="tabular-nums">{signed(percent(value), value)}</output>
          </span>
          <input
            type="range"
            min={0}
            max={max}
            step={0.1}
            value={Math.min(max, Math.round(value * 1000) / 10)}
            onChange={(e) => onChange(Number(e.target.value) / 100)}
            aria-valuetext={`${percent(value)} higher risk scores`}
            className="mt-2 w-full accent-accent"
          />
          <span className="flex justify-between text-footer text-subtle">
            <span>None</span>
            <span>Every type at its cap, {signed(percent(max / 100), max)}</span>
          </span>
        </label>
      )}
      {tips && (
        <p className="mt-3 text-sm font-medium text-low">
          This rise takes overall growth to the cap, so the cap now applies and cuts back every type
          above it.
        </p>
      )}

      <div
        tabIndex={0}
        role="region"
        aria-label="Risk growth by enrollment type"
        className="mt-6 overflow-x-auto"
      >
        <table className="w-full min-w-[32rem] text-sm tabular-nums">
          <caption className="sr-only">Risk growth by enrollment type, against the cap</caption>
          <thead>
            <tr className="border-b text-left text-footer text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Enrollment type
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Share of target
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Growth since BY3
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Cap
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Counted{value ? ", with this rise" : ""}
              </th>
            </tr>
          </thead>
          <tbody>
            {ENROLLMENT_TYPES.map((k) => (
              <tr key={k} className="border-b last:border-0">
                <th scope="row" className="py-2 pr-4 text-left font-normal text-ink">
                  {TYPES[k]}
                </th>
                <td className="py-2 pr-4 text-right">{percent(profile.weights[k] / total)}</td>
                <td className="py-2 pr-4 text-right">
                  {growth(profile.hccPy[k] / profile.hccBy3[k])}
                </td>
                <td className="py-2 pr-4 text-right">{growth(now.limit[k])}</td>
                <td className="py-2 text-right">
                  <span className={then.atCap[k] ? "font-semibold text-ink" : ""}>
                    {growth(then.ratios[k])}
                  </span>
                  {then.atCap[k] && <span className="ml-1 text-footer text-accent">at cap</span>}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t font-semibold text-ink">
              <th scope="row" className="py-2 pr-4 text-left">
                Weighted
              </th>
              <td />
              <td className="py-2 pr-4 text-right">
                {growth(
                  ENROLLMENT_TYPES.reduce(
                    (t, k) =>
                      t + (profile.weights[k] / total) * (profile.hccPy[k] / profile.hccBy3[k]),
                    0,
                  ),
                )}
              </td>
              <td className="py-2 pr-4 text-right">
                {profile.rule === "demographic" ? growth(cap) : "By type"}
              </td>
              <td className="py-2 text-right">{growth(then.aggregate)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="mt-4 text-footer text-subtle">
        Growth is the ratio of the performance-year risk score to the third benchmark year&apos;s,
        for each type. Rules: CMS Shared Savings and Losses methodology specifications, version 14,
        section 3.2.4; 42 CFR 425.605(a)(1) and 425.610(a)(2). Source: CMS results_{year}.csv, PY
        {year} (prospective HCC and demographic risk scores and risk weights by enrollment type),
        taken as renormalized. The dollar change scales the whole target by the change in the
        weighted ratio. CMS applies each type&apos;s ratio to that type&apos;s historical benchmark,
        so this is a close estimate.
      </p>
    </section>
  );
}
