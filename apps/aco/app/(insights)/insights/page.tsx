import type { Metadata } from "next";
import Link from "next/link";
import { caseMix, proofs } from "@/lib/case-mix";
import { models, performanceRows } from "@/lib/data";
import { tenths } from "@/lib/drivers";
import { count, percent } from "@/lib/format";
import { YEARS } from "@/lib/types";

export const metadata: Metadata = {
  title: "Insights",
  description:
    "What goes with ACOs saving more, and whether Medicare's risk score can fairly adjust how much care they use. Every test shown. CMS public data.",
};

const YEAR = YEARS[0];

/** The two studies in a sentence and a few numbers each, so a reader can pick one. */
export default function Insights() {
  const admissions = performanceRows(YEAR).flatMap((r) => {
    const [x, y] = [r.value.admissions, r.value.savings_rate];
    return x === null || x <= 0 || y === null ? [] : [{ x, y }];
  });
  const t = tenths(admissions);
  const [fewest, most] = [t[0]!, t.at(-1)!];
  const joint = models.joint_drivers.drivers;
  const holds = joint.filter((d) => d.verdict === "holds").length;
  const quality = models.quality_measures;
  const held = quality.tests.filter((x) => x.holds_up).length;
  const measures = Object.values(proofs);
  const adjusted = measures.filter((p) => p?.model).length;

  const studies = [
    {
      href: "/drivers",
      title: "What goes with saving more",
      finding:
        "ACOs that use less hospital and nursing care tend to save more. But most of what separates one ACO from another is something these files don't show.",
      numbers: [
        [
          `${percent(fewest.y)} vs ${percent(most.y)}`,
          `typical savings, fewest admissions vs most, ${YEAR}`,
        ],
        [`${holds} of ${joint.length}`, "traits that still matter when weighed together"],
        [`${held} of ${quality.n_tests}`, "quality links that survive every check"],
      ],
    },
    {
      href: "/case-mix",
      title: "Risk scores and care use",
      finding:
        "Medicare's risk score helps explain spending. It can't fairly adjust how much care an ACO uses, so the app shows use as published.",
      numbers: [
        [`${adjusted} of ${measures.length}`, "use measures that could be fairly adjusted"],
        [count(caseMix.rows), `ACO-years tested, from ${caseMix.acos} ACOs`],
        ["Held out", "every model was scored on ACOs it hadn't seen"],
      ],
    },
  ];

  return (
    <div className="page-container">
      <h1 className="max-w-3xl font-serif text-title text-ink">What the data says</h1>
      <p className="mt-4 max-w-2xl text-lead">
        Before comparing ACOs, I wanted two answers: what actually goes with saving more, and
        whether you can fairly adjust for who an ACO serves. Each study starts with what I found and
        shows every test, including the ones that came up empty.
      </p>
      <ul className="mt-10 grid gap-6 lg:grid-cols-2">
        {studies.map((s) => (
          <li key={s.href}>
            <Link
              href={s.href}
              className="group flex h-full flex-col rounded-card border p-6 transition-colors hover:border-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:p-8"
            >
              <span className="flex items-center justify-between font-serif text-2xl text-ink">
                {s.title}
                <span
                  aria-hidden="true"
                  className="text-accent transition-transform group-hover:translate-x-1"
                >
                  →
                </span>
              </span>
              <span className="mt-3 text-blurb">{s.finding}</span>
              <span className="mt-6 grid grid-cols-3 gap-4 border-t pt-5">
                {s.numbers.map(([big, small]) => (
                  <span key={small}>
                    <span className="block font-serif text-2xl text-ink tabular-nums">{big}</span>
                    <span className="mt-1 block text-footer text-muted-foreground">{small}</span>
                  </span>
                ))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 max-w-2xl text-footer text-subtle">
        These are patterns across ACOs, not proof that changing one thing changes savings. Source:
        CMS results files, PY2022–25, and the fitted models in the project&apos;s
        model_results.json.
      </p>
    </div>
  );
}
