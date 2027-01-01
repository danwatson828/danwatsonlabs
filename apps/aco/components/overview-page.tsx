import Link from "next/link";
import { AcoSearch } from "@/components/aco-search";
import { Fact, History } from "@/components/fact";
import { RateSwarm } from "@/components/rate-swarm";
import { Term } from "@/components/term";
import { YearSwitch } from "@/components/year-switch";
import { proofs } from "@/lib/case-mix";
import { everyLever, type Closing } from "@/lib/closing";
import { acosIn, listRows, models, programSeries, upsideOf } from "@/lib/data";
import { compactDollars, count, percent, signed } from "@/lib/format";
import { median } from "@/lib/peers";
import { acoHref, acosHref, compareHref, overviewHref } from "@/lib/routes";
import { YEARS, type AcoYear, type Year } from "@/lib/types";

const closing = models.gap_closing as unknown as Closing;

const shareEarned = (rows: AcoYear[]) =>
  rows.filter((r) => r.earned_savings_loss > 0).length / rows.length;
const paidOut = (rows: AcoYear[]) =>
  rows.reduce((t, r) => t + Math.max(0, r.earned_savings_loss), 0);
const medicareKept = (rows: AcoYear[]) =>
  rows.reduce((t, r) => t + r.benchmark_minus_expenditure - r.earned_savings_loss, 0);
const typicalRate = (rows: AcoYear[]) => median(rows.map((r) => r.savings_rate))!;

/** The front page: the program in a few numbers and one chart, then doors to everything else. */
export function OverviewPage({ year }: { year: Year }) {
  const all = acosIn(year);
  const owed = all.filter((r) => r.earned_savings_loss < 0);
  const rows = listRows(year);
  const period = String(year);
  const through = (pts: ReturnType<typeof programSeries>) => pts.filter((p) => p.period <= period);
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
  const holds = models.joint_drivers.drivers.filter((d) => d.verdict === "holds").length;
  const adjusted = Object.values(proofs).filter((p) => p?.model).length;
  const leaders = [...all].sort((a, b) => b.earned_savings_loss - a.earned_savings_loss);

  return (
    <div className="page-container">
      <div className="grid gap-8 lg:grid-cols-[3fr_2fr] lg:items-end">
        <div>
          <h1 className="max-w-3xl font-serif text-title text-ink">
            Most ACOs save Medicare money. Few catch up with the best.
          </h1>
          <p className="mt-4 max-w-2xl text-lead">
            An <Term k="aco">ACO</Term> is a group of doctors and hospitals that share
            responsibility for a set of Medicare patients. Each gets a yearly{" "}
            <Term k="benchmark">spending target</Term>. Come in under it, meet a quality bar, and
            the ACO keeps part of the difference. Here is how all {count(all.length)} did in {year}.
          </p>
        </div>
        <div>
          <AcoSearch
            acos={all.map((r) => ({
              id: r.aco_id,
              name: r.aco_name,
              states: r.service_area_states?.join(", ") ?? "Area not published",
            }))}
            hrefBase={{ prefix: "/aco/", suffix: `/${year}` }}
            placeholder={`Find one of ${count(all.length)} ACOs by name or ID`}
          />
          <div className="mt-4">
            <YearSwitch
              links={YEARS.map((y) => ({ year: y, href: overviewHref(y) }))}
              current={year}
            />
          </div>
        </div>
      </div>

      <dl className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact
          value={percent(shareEarned(all), 0)}
          label="earned a share of savings"
          context={`${owed.length} owed money back`}
          history={
            <History
              title="Share of ACOs paid for savings"
              points={through(programSeries(shareEarned))}
              current={period}
              format={(n) => percent(n, 0)}
              better="higher"
              typicalLabel={null}
            />
          }
        />
        <Fact
          value={compactDollars(paidOut(all))}
          label={<Term k="earned">paid to ACOs</Term>}
          context={`${compactDollars(median(all.filter((r) => r.earned_savings_loss > 0).map((r) => r.earned_savings_loss))!)} for the typical ACO that was paid`}
          history={
            <History
              title="Paid to ACOs, all ACOs together"
              points={through(programSeries(paidOut))}
              current={period}
              format={compactDollars}
              better={null}
              typicalLabel={null}
              note="2019 is two overlapping periods, shown separately."
            />
          }
        />
        <Fact
          value={compactDollars(medicareKept(all))}
          label={<Term k="medicareKept">kept by Medicare</Term>}
          context="after paying the ACOs their share"
          history={
            <History
              title="Kept by Medicare, all ACOs together"
              points={through(programSeries(medicareKept))}
              current={period}
              format={compactDollars}
              better="higher"
              typicalLabel={null}
              zero
            />
          }
        />
        <Fact
          value={percent(typicalRate(all))}
          label={<Term k="savingsRate">typical savings rate</Term>}
          context="half of ACOs did better, half worse"
          history={
            <History
              title="Typical ACO's savings rate"
              points={through(programSeries(typicalRate))}
              current={period}
              format={(n) => percent(n)}
              better="higher"
              typicalLabel={null}
              zero
              note="Targets were set differently before 2024."
            />
          }
        />
      </dl>
      <p className="mt-3 text-footer text-subtle">
        Tap a number to see it every year since 2014. Source: CMS results_{year}.csv, PY{year}{" "}
        (BnchmkMinExp, Sav_rate, EarnSaveLoss), and earlier years&apos; files.
      </p>

      <div className="mt-10 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <section aria-labelledby="rates" className="rounded-card bg-accent-soft p-5 md:p-8">
          <h2 id="rates" className="font-serif text-2xl text-ink">
            Every ACO&apos;s savings rate, {year}
          </h2>
          <p className="mt-1 max-w-2xl text-footer text-muted-foreground">
            One dot per ACO. Right of the line, it came in under target; left, it went over. Hover
            or tap a dot for its name, and click to open it.
          </p>
          <RateSwarm
            dots={all.map((r) => ({ id: r.aco_id, name: r.aco_name, value: r.savings_rate }))}
            year={year}
            label={`Savings rates of ${all.length} ACOs in ${year}.`}
            height={150}
          />
          <p className="mt-1 text-footer text-muted-foreground">
            The few past either end sit at the edge.
          </p>
        </section>
        <Worth year={year} ladder={ladder} checked={checked} />
      </div>

      <section aria-labelledby="top" className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="top" className="font-serif text-2xl text-ink">
            Paid the most in {year}
          </h2>
          <Link
            href={acosHref(year)}
            className="text-link font-semibold text-accent underline-offset-4 hover:underline"
          >
            See all {count(all.length)} →
          </Link>
        </div>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {leaders.slice(0, 5).map((r, i) => (
            <li key={r.aco_id}>
              <Link
                href={acoHref(r.aco_id, year)}
                className="flex h-full flex-col rounded-card border p-4 hover:border-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className="text-footer text-subtle">#{i + 1}</span>
                <span className="mt-1 line-clamp-2 font-medium text-ink">{r.aco_name}</span>
                <span className="mt-auto pt-3 font-serif text-2xl text-ink tabular-nums">
                  {compactDollars(r.earned_savings_loss)}
                </span>
                <span className="text-footer text-muted-foreground">
                  {percent(r.savings_rate)} under target
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="next" className="mt-14">
        <h2 id="next" className="font-serif text-heading text-ink">
          Where to go from here
        </h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Door
            href={acosHref(year)}
            title="Browse every ACO"
            text={`Filter ${count(all.length)} ACOs by contract, size, state and result, sort them, and download the list.`}
          />
          <Door
            href={compareHref([], year)}
            title="Compare a few"
            text="Put two to four ACOs side by side, against the same peers."
          />
          <Door
            href="/drivers"
            title="What goes with saving more"
            text={`I tested ${models.joint_drivers.drivers.length} traits together. ${holds} still matter once the others are accounted for.`}
          />
          <Door
            href="/case-mix"
            title="Can risk scores level the field?"
            text={`Only ${adjusted} of ${Object.keys(proofs).length} measures of care use could be fairly adjusted for who an ACO serves.`}
          />
        </ul>
      </section>
    </div>
  );
}

function Door({ href, title, text }: { href: string; title: string; text: string }) {
  return (
    <li>
      <Link
        href={href}
        className="group flex h-full flex-col rounded-card border p-5 transition-colors hover:border-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="flex items-center justify-between font-semibold text-ink">
          {title}
          <span
            aria-hidden="true"
            className="text-accent transition-transform group-hover:translate-x-1"
          >
            →
          </span>
        </span>
        <span className="mt-2 text-sm">{text}</span>
      </Link>
    </li>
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
        How much more the typical ACO would have kept in {year} by matching similar ACOs on hospital
        stays, nursing-facility stays and ER visits.
      </p>
      <ol className="mt-6 grid h-56 grid-cols-3 items-end gap-3 sm:gap-6">
        {ladder.map((s) => (
          <li key={s.label} className="flex h-full flex-col justify-end">
            <span className="font-serif text-2xl text-ink tabular-nums">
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
          Hardly any get there. Of {count(h.followed)} ACOs behind their peers&apos; top quarter in
          2022–24, {h.reached} had caught up on everything a year later, about what chance alone
          would give. Another {h.left} had left the program.{" "}
          <span className="text-muted-foreground">
            Allowing for the target falling as use falls, the top quarter is worth{" "}
            {signed(compactDollars(checked), 1)}.
          </span>
        </p>
      )}
      <p className="mt-4 text-footer text-subtle">
        After the payment rules, against similar ACOs, taking the smaller of two kinds of peer. A
        quarter of avoided spending is assumed to come back as other care. An estimate, not a
        forecast. Source: CMS results_{year}.csv, PY{year} (ADM, P_SNF_ADM, SNF_LOS, P_EDV_Vis −
        P_EDV_Vis_HOSP), run through the program&apos;s payment rules.
      </p>
    </section>
  );
}
