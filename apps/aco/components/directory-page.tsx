import { AcoList } from "@/components/aco-list";
import { YearSwitch } from "@/components/year-switch";
import { acosIn, listRows, rateHistory } from "@/lib/data";
import { count } from "@/lib/format";
import { acosHref } from "@/lib/routes";
import { YEARS, type Year } from "@/lib/types";

/** Every ACO in a year: a short chart, filters that grey it out, and a list that scrolls whole. */
export function DirectoryPage({ year }: { year: Year }) {
  const all = acosIn(year);
  return (
    <div className="page-container">
      <h1 className="font-serif text-title text-ink">All ACOs, {year}</h1>
      <p className="mt-3 max-w-2xl text-lead">
        {count(all.length)} ACOs reported results for {year}. Filter them, sort them, open one, or
        tick up to four to compare.
      </p>
      <div className="mt-5">
        <YearSwitch links={YEARS.map((y) => ({ year: y, href: acosHref(y) }))} current={year} />
      </div>
      <AcoList key={year} rows={listRows(year)} year={year} history={rateHistory(year)} />
      <p className="mt-4 text-footer text-subtle">
        Source: CMS Performance Year Financial and Quality Results, results_{year}.csv, PY{year}{" "}
        (BnchmkMinExp, Sav_rate, EarnSaveLoss, QualScore, N_AB). States are the areas each ACO
        serves, from the CMS ACO roster. Upside is what matching similar ACOs&apos; top quarter on
        hospital, nursing-facility and ER use would have been worth after the payment rules, the
        smaller of two kinds of peer. The reality check lets the target fall as use falls, the way
        it has across ACOs. Neither is a forecast.
      </p>
    </div>
  );
}
