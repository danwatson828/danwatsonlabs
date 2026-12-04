import Link from "next/link";
import { Stat } from "@dwl/ui/components/stat";
import { AcoList } from "@/components/aco-list";
import { everyLever, type Closing } from "@/lib/closing";
import { acosIn, listRows, models } from "@/lib/data";
import { compactDollars, percent, signed } from "@/lib/format";
import { median } from "@/lib/peers";
import { YEARS, type Year } from "@/lib/types";

export function ListPage({ year }: { year: Year }) {
  const all = acosIn(year);
  const earned = all.filter((r) => r.earned_savings_loss > 0);
  const owed = all.filter((r) => r.earned_savings_loss < 0);
  const net = all.reduce((t, r) => t + r.benchmark_minus_expenditure - r.earned_savings_loss, 0);
  const paid = earned.reduce((t, r) => t + r.earned_savings_loss, 0);
  const rows = listRows(year);
  const caught = everyLever(models.gap_closing as unknown as Closing);
  const middle = (key: "upside" | "upside_observed") =>
    signed(compactDollars(median(rows.flatMap((r) => r[key] ?? []))!), 1);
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
          value={middle("upside")}
          label={`median ACO's upside: what it would keep by reaching its peers' top quarter on use. ${middle("upside_observed")} on the reality check.${caught ? ` ${caught}.` : ""}`}
        />
      </dl>
      <AcoList key={year} rows={rows} year={year} />
      <p className="mt-4 text-footer text-subtle">
        Source: CMS Performance Year Financial and Quality Results, results_{year}.csv, PY{year}{" "}
        (BnchmkMinExp, Sav_rate, EarnSaveLoss, QualScore, N_AB). States are service-area states from
        the CMS ACO roster.
      </p>
      <p className="mt-2 max-w-3xl text-footer text-subtle">
        Upside is the change in what the ACO would keep, under the program&apos;s payment rules, if
        it reached its peers&apos; 75th percentile on every one of admissions, SNF stays, SNF length
        of stay and ED visits where it is behind. It is figured twice, against ACOs with similar
        contracts and against the 30 whose people are most alike, and the smaller is shown. A dash
        means there is no fair match. The lever named has the most in it. A quarter of avoided spend
        is assumed to return as other care, and the benchmark is held fixed. The reality check
        isn&apos;t: it moves gross savings the way they have moved across ACOs, where benchmarks
        tend to fall when admissions do, and it can&apos;t price SNF length of stay, so it shows a
        dash where that is the only gap. It is usually smaller, but can be larger where SNF stays
        are the gap. Neither is a forecast.
      </p>
      {caught && <EveryLever closing={models.gap_closing as unknown as Closing} />}
    </div>
  );
}

/** docs/methods/aco-gap-closing.md: how often ACOs behind did what the upside assumes. */
function EveryLever({ closing }: { closing: Closing }) {
  const h = closing.every_lever.horizons;
  const n = (c: { reached: number; followed: number }) =>
    `${c.reached} of ${c.followed.toLocaleString("en-US")}`;
  return (
    <p className="mt-2 max-w-3xl text-footer text-subtle">
      Almost no ACO does what the upside assumes. Of ACOs behind their peers&apos; top quarter on at
      least one of the four in PY2022–24 and still in the program a year later, {n(h["1"])} were at
      it on every one; {h["1"].left} more had left. Three years on it was {n(h["3"])}, with{" "}
      {h["3"].left} gone. Luck alone, measured by running the years backwards, puts as many or more
      there. Method: docs/methods/aco-gap-closing.md.
    </p>
  );
}
