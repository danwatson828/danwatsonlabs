import Link from "next/link";
import { Stat } from "@dwl/ui/components/stat";
import { AcoList } from "@/components/aco-list";
import { everyLever, type Closing } from "@/lib/closing";
import { acosIn, listRows, models, upsideOf } from "@/lib/data";
import { compactDollars, count, percent, signed } from "@/lib/format";
import { median } from "@/lib/peers";
import { YEARS, type Year } from "@/lib/types";

const closing = models.gap_closing as unknown as Closing;

export function ListPage({ year }: { year: Year }) {
  const all = acosIn(year);
  const earned = all.filter((r) => r.earned_savings_loss > 0);
  const owed = all.filter((r) => r.earned_savings_loss < 0);
  const net = all.reduce((t, r) => t + r.benchmark_minus_expenditure - r.earned_savings_loss, 0);
  const paid = earned.reduce((t, r) => t + r.earned_savings_loss, 0);
  const rows = listRows(year);
  const typical = (values: (number | null)[]) =>
    median(values.flatMap((v) => (v === null ? [] : [v])))!;
  const ladder = [
    {
      label: "Its peers' median",
      value: typical(all.map((r) => upsideOf(r, year, 50)?.net ?? null)),
    },
    { label: "Their top quarter", value: typical(rows.map((r) => r.upside)) },
    {
      label: "Their best tenth",
      value: typical(all.map((r) => upsideOf(r, year, 90)?.net ?? null)),
    },
  ];
  const checked = typical(rows.map((r) => r.upside_observed));

  return (
    <div className="page-container">
      <h1 className="max-w-3xl font-serif text-title text-ink">
        Most ACOs save Medicare money. Few catch up with the best.
      </h1>
      <p className="mt-4 max-w-2xl text-lead">
        An accountable care organization, or ACO, is a group of doctors, hospitals and other
        providers who share responsibility for a set of Medicare patients. Medicare gives each one a
        yearly spending target, which it calls a benchmark. Spend enough below it and meet a quality
        bar, and the ACO keeps part of the difference. Here is how all {count(all.length)} did in{" "}
        {year}, from Medicare&apos;s public files.
      </p>
      <nav aria-label="Performance year" className="mt-6">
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
      <AcoList key={year} rows={rows} year={year}>
        <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr] lg:gap-10">
          <Worth year={year} ladder={ladder} checked={checked} />
          <dl className="grid grid-cols-2 gap-6 self-center lg:grid-cols-1">
            <Stat
              value={percent(earned.length / all.length, 0)}
              label={`of ${all.length} ACOs earned a share of what they saved; ${owed.length} owed money back`}
            />
            <Stat value={compactDollars(paid)} label="paid to the ACOs that earned it" />
            <Stat value={compactDollars(net)} label="kept by Medicare after paying ACOs" />
          </dl>
        </div>
      </AcoList>
      <p className="mt-4 text-footer text-subtle">
        Source: CMS Performance Year Financial and Quality Results, results_{year}.csv, PY{year}{" "}
        (BnchmkMinExp, Sav_rate, EarnSaveLoss, QualScore, N_AB). States are service-area states from
        the CMS ACO roster.
      </p>
      <p className="mt-2 max-w-3xl text-footer text-subtle">
        How catching up is priced: for each ACO, the change in what it would keep under the
        program&apos;s payment rules if it matched its peers on admissions, SNF stays, SNF length of
        stay and ED visits, wherever it is behind. Peers are ACOs with similar contracts, and
        separately the 30 whose patients are most alike; the smaller figure is used, and ACOs with
        no fair match are left out. A quarter of the avoided spending is assumed to come back as
        other care, and the benchmark is held still. The reality check lets the benchmark move the
        way it has moved across ACOs when admissions fall. It is usually smaller, and it can&apos;t
        price SNF length of stay. Neither is a forecast. How often ACOs catch up:
        docs/methods/aco-gap-closing.md.
      </p>
    </div>
  );
}

/** docs/methods/aco-gap-closing.md decides whether the line under the ladder is shown. */
function Worth({
  year,
  ladder,
  checked,
}: {
  year: Year;
  ladder: { label: string; value: number }[];
  checked: number;
}) {
  const top = Math.max(...ladder.map((s) => s.value), 1);
  const rare = everyLever(closing);
  const h = closing.every_lever.horizons["1"];
  return (
    <section aria-labelledby="worth" className="rounded-card border p-5 md:p-8">
      <h2 id="worth" className="font-serif text-2xl text-ink">
        What catching up is worth
      </h2>
      <p className="mt-2 max-w-xl text-blurb">
        In {year}, the typical ACO would have kept this much more by matching similar ACOs on
        hospital admissions, nursing-facility stays and ER visits.
      </p>
      <ol className="mt-6 grid h-56 grid-cols-3 items-end gap-3 sm:gap-6">
        {ladder.map((s) => (
          <li key={s.label} className="flex h-full flex-col justify-end">
            <span className="font-serif text-2xl text-ink tabular-nums sm:text-stat">
              {signed(compactDollars(s.value), 1)}
            </span>
            <span
              aria-hidden="true"
              className="mt-2 block w-10 rounded-t-[4px] bg-accent sm:w-14"
              style={{ height: `${Math.max(4, (s.value / top) * 60)}%` }}
            />
            <span className="mt-2 border-t pt-2 text-footer text-muted-foreground">{s.label}</span>
          </li>
        ))}
      </ol>
      {rare && (
        <p className="mt-5 text-blurb text-ink">
          Hardly any get there. Across 2022–24, of {count(h.followed)} ACOs behind their peers&apos;
          top quarter, {h.reached} had matched it on everything a year later, about what chance
          alone gives. Another {h.left} had left the program.{" "}
          <span className="text-muted-foreground">
            On the reality check, the top quarter is worth {signed(compactDollars(checked), 1)}.
          </span>
        </p>
      )}
    </section>
  );
}
