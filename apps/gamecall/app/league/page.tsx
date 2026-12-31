import type { Metadata } from "next";
import { Tabs } from "@/components/coaches/tabs";
import { Trend } from "@/components/coaches/trend";
import { preview } from "@/lib/preview";
import { trends } from "@/lib/trend-files";
import { leagueSummary, type Ranged } from "@/lib/trends";

export const metadata: Metadata = preview(
  "How NFL teams learned to go for it",
  leagueSummary(trends()),
  "page=league",
);

const percent = ([x]: Ranged) => `${Math.round(x)}%`;
const range = ([, low, high]: Ranged) => `${Math.round(low)}% to ${Math.round(high)}%`;

export default function Page() {
  const data = trends();
  const { league, distance } = data;
  const [first, last] = [league[0]!, league.at(-1)!];
  const label = (s: { season: number }) => ({ key: String(s.season), label: String(s.season) });
  return (
    <div className="max-w-3xl">
      <Tabs on="/league" />
      <h1 className="mt-4 font-display text-verdict font-bold text-balance text-ink">
        Teams go for it far more than they used to
      </h1>
      <p className="mt-3 text-lg text-pretty">
        {leagueSummary(data)} They still kick on {Math.round(100 - last.go[0])}% of the fourth downs
        where the model estimates going was clearly better.
      </p>

      <section aria-labelledby="go" className="mt-10">
        <h2 id="go" className="font-display text-section font-semibold text-ink">
          Went for it when the model clearly said go
        </h2>
        <p className="mt-2 mb-4">The share of those fourth downs, each season.</p>
        <Trend
          title="Share that went when the model clearly said go, by season"
          min={0}
          max={100}
          points={league.map((s) => ({
            ...label(s),
            value: s.go[0],
            text: `${s.season}: ${percent(s.go)} of ${s.clear_go.toLocaleString("en-US")} (90% range ${range(s.go)})`,
          }))}
        />
      </section>

      <section aria-labelledby="cost" className="mt-10">
        <h2 id="cost" className="font-display text-section font-semibold text-ink">
          Decisions cost teams about{" "}
          {first.gave_up[0] > 1.8 * last.gave_up[0] ? "half" : "less than"} what they did
        </h2>
        <p className="mt-2 mb-4">
          Points of win probability a team gave up per game by not taking the model&apos;s best
          option, on fourth downs and tries. Lower is better: {first.gave_up[0].toFixed(1)} in{" "}
          {first.season}, {last.gave_up[0].toFixed(1)} in {last.season}.
        </p>
        <Trend
          title="Points given up per team per game, by season"
          min={0}
          max={Math.ceil(Math.max(...league.map((s) => s.gave_up[2])))}
          points={league.map((s) => ({
            ...label(s),
            value: s.gave_up[0],
            text: `${s.season}: ${s.gave_up[0].toFixed(1)} points a game (90% range ${s.gave_up[1].toFixed(1)} to ${s.gave_up[2].toFixed(1)})`,
          }))}
        />
      </section>

      <section aria-labelledby="distance" className="mt-10">
        <h2 id="distance" className="font-display text-section font-semibold text-ink">
          It grew at every distance
        </h2>
        <p className="mt-2">
          How often teams went when the model clearly said go, by yards needed.
        </p>
        <table className="mt-3 w-full text-left tabular-nums">
          <thead className="border-b text-sm text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 font-medium">
                Needed
              </th>
              {distance[0]!.spans.map((s) => (
                <th key={s.years[0]} scope="col" className="py-2 pl-3 text-right font-medium">
                  {s.years.join("–")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {distance.map((d) => (
              <tr key={d.distance} className="border-b">
                <th scope="row" className="py-3 font-normal text-ink">
                  {d.distance}
                </th>
                {d.spans.map((s) => (
                  <td key={s.years[0]} className="py-3 pl-3 text-right">
                    <span className="font-semibold text-ink">{percent(s.went)}</span>
                    <span className="block text-sm text-muted-foreground">
                      {range(s.went)}, of {s.n.toLocaleString("en-US")}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <details className="mt-10 border-t pt-5">
        <summary className="font-display text-section font-semibold text-ink">
          What to know about these numbers
        </summary>
        <div className="mt-4 space-y-3">
          <p>
            <strong className="font-semibold text-ink">Not the coach score.</strong> That one sets
            every season&apos;s average to zero, so it can&apos;t show the league improving. These
            are plain counts and costs.
          </p>
          <p>
            <strong className="font-semibold text-ink">The model may like going too much.</strong>{" "}
            Before 2012, teams that kicked when it preferred going won about a point more often than
            it expected. So some early kicks were probably closer calls than they look here.
          </p>
          <p>
            <strong className="font-semibold text-ink">Clear calls only,</strong> except for the
            cost, which counts every call. Overtime until the next score wins and most calls in the
            last 2:15 of close games are never clear, because the model is weakest there.
          </p>
          <p>
            <strong className="font-semibold text-ink">Ranges</strong> come from resampling games.
            They cover chance, not a mistake the model makes everywhere.
          </p>
        </div>
      </details>

      <details className="mt-5 border-t pt-5">
        <summary className="font-display text-section font-semibold text-ink">
          Every season in a table
        </summary>
        <table className="mt-3 w-full text-left tabular-nums">
          <thead className="text-sm text-muted-foreground">
            <tr>
              {["Season", "Went when clear", "Clear calls matched", "Given up a game"].map((h) => (
                <th key={h} scope="col" className="py-2 pr-3 align-bottom font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...league].reverse().map((s) => (
              <tr key={s.season} className="border-t">
                <th scope="row" className="py-2 pr-3 font-normal text-ink">
                  {s.season}
                </th>
                <td className="py-2 pr-3">{percent(s.go)}</td>
                <td className="py-2 pr-3">{percent(s.right)}</td>
                <td className="py-2 pr-3">{s.gave_up[0].toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
