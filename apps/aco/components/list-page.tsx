import Link from "next/link";
import { Stat } from "@dwl/ui/components/stat";
import { AcoList } from "@/components/aco-list";
import { acosIn, listRows } from "@/lib/data";
import { compactDollars, percent } from "@/lib/format";
import { median } from "@/lib/peers";
import { YEARS, type Year } from "@/lib/types";

export function ListPage({ year }: { year: Year }) {
  const all = acosIn(year);
  const earned = all.filter((r) => r.earned_savings_loss > 0);
  const owed = all.filter((r) => r.earned_savings_loss < 0);
  const net = all.reduce((t, r) => t + r.benchmark_minus_expenditure - r.earned_savings_loss, 0);
  const paid = earned.reduce((t, r) => t + r.earned_savings_loss, 0);
  return (
    <div className="page-container">
      <h1 className="font-serif text-title text-ink">
        Who leads, and what would catching up be worth?
      </h1>
      <p className="mt-4 max-w-2xl text-lead">
        Every Medicare Shared Savings Program ACO, ranked against peers you define, with the dollars
        at stake in reaching the median, the top quarter or the best tenth.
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
      <dl className="mt-8 grid grid-cols-2 gap-8 lg:grid-cols-4">
        <Stat
          value={percent(earned.length / all.length, 0)}
          label={`of ${all.length} ACOs earned shared savings; ${owed.length} owed losses`}
        />
        <Stat value={compactDollars(paid)} label="paid to ACOs that earned" />
        <Stat value={compactDollars(net)} label="Medicare's net, after paying ACOs" />
        <Stat
          value={percent(median(all.map((r) => r.savings_rate))!)}
          label="median savings rate"
        />
      </dl>
      <AcoList key={year} rows={listRows(year)} year={year} />
      <p className="mt-4 text-footer text-subtle">
        Source: CMS Performance Year Financial and Quality Results, results_{year}.csv, PY{year}{" "}
        (BnchmkMinExp, Sav_rate, EarnSaveLoss, QualScore, N_AB). States are service-area states from
        the CMS ACO roster.
      </p>
    </div>
  );
}
