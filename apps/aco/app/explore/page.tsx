import type { Metadata } from "next";
import { Explorer, type ExploreData } from "@/components/explorer";
import { YearSwitch } from "@/components/year-switch";
import { acosIn, qualityValue } from "@/lib/data";
import { EXPLORE_METRICS, exploreMetric } from "@/lib/explore";
import { figuresOf } from "@/lib/sources-data";
import { YEARS, type Year } from "@/lib/types";

export const metadata: Metadata = {
  title: "Explore",
  description: "Put any two ACO measures side by side across every ACO, from CMS public data.",
};

type Search = Record<string, string | string[] | undefined>;

function dataFor(year: Year): ExploreData {
  const rows = acosIn(year).filter((r) => !r.mid_year_termination);
  const figures = rows.map((r) => figuresOf(r.aco_id, year));
  const extras = rows.map((r) => ({
    readmissions: qualityValue(r.aco_id, year, "Measure_479"),
    uamcc: qualityValue(r.aco_id, year, "Measure_484"),
  }));
  return {
    year,
    ids: rows.map((r) => r.aco_id),
    names: rows.map((r) => r.aco_name),
    states: rows.map((r) => r.service_area_states ?? []),
    tracks: rows.map((r) => r.track),
    values: Object.fromEntries(
      EXPLORE_METRICS.map((m) => [
        m.key,
        rows.map((r, i) => {
          const v = m.of(r, extras[i]!, figures[i]!);
          return v === null || !Number.isFinite(v) ? null : Number(v.toPrecision(5));
        }),
      ]),
    ),
  };
}

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const one = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const asked = Number(one("year"));
  const year = (YEARS as readonly number[]).includes(asked) ? (asked as Year) : YEARS[0];
  const data = dataFor(year);
  const id = one("id") ?? "";
  return (
    <div className="page-container space-y-6 pb-16">
      <header className="space-y-2">
        <h1 className="font-serif text-heading text-ink">Explore</h1>
        <p className="max-w-3xl text-lead text-subtle">
          Put any two measures side by side across every ACO, and see whether they move together.
          Pick an idea below to start, filter to a state or track, and mark one ACO to see where it
          sits.
        </p>
      </header>
      <YearSwitch
        current={year}
        links={YEARS.map((y) => ({
          year: y,
          href: `/explore?year=${y}&x=${one("x") ?? "admissions"}&y=${one("y") ?? "savings_rate"}`,
        }))}
      />
      <Explorer
        key={year}
        data={data}
        initial={{
          x: exploreMetric(one("x"))?.key ?? "admissions",
          y: exploreMetric(one("y"))?.key ?? "savings_rate",
          state: one("state") ?? "",
          track: one("track") ?? "",
          id: data.ids.includes(id) ? id : "",
        }}
      />
    </div>
  );
}
