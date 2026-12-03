import Link from "next/link";
import { AcoList } from "@/components/aco-list";
import { listRows } from "@/lib/data";
import { YEARS, type Year } from "@/lib/types";

export function ListPage({ year }: { year: Year }) {
  return (
    <div className="page-container">
      <h1 className="font-serif text-title text-ink">What could this ACO be worth?</h1>
      <p className="mt-4 max-w-2xl text-lead">
        Pick a Medicare Shared Savings Program ACO to see what it earned, where its spending differs
        from its peers, and what changing utilization, quality or risk coding would do to its net
        savings.
      </p>
      <nav aria-label="Performance year" className="mt-8">
        <ul className="flex flex-wrap gap-2">
          {YEARS.map((y) => (
            <li key={y}>
              <Link
                href={y === YEARS[0] ? "/" : `/year/${y}`}
                aria-current={y === year ? "page" : undefined}
                className="inline-block rounded-full border px-4 py-1.5 text-footer font-semibold text-muted-foreground hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-accent"
              >
                {y}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <AcoList key={year} rows={listRows(year)} year={year} />
      <p className="mt-4 text-footer text-subtle">
        Source: CMS Performance Year Financial and Quality Results, results_{year}.csv, PY{year}{" "}
        (BnchmkMinExp, Sav_rate, EarnSaveLoss, QualScore, N_AB). States are service-area states from
        the CMS ACO roster.
      </p>
    </div>
  );
}
