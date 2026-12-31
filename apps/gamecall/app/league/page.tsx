import type { Metadata } from "next";
import { Tabs } from "@/components/coaches/tabs";
import { Trend } from "@/components/coaches/trend";
import { Fold, Part, Strip, Top } from "@/components/page";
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

/** Then and now on one line, for each distance. */
function Distances({ rows }: { rows: ReturnType<typeof trends>["distance"] }) {
  const spans = rows[0]!.spans;
  return (
    <table className="w-full table-fixed text-left tabular-nums">
      <thead className="border-b-2 border-ink text-sm text-muted-foreground">
        <tr>
          <th scope="col" className="w-26 py-2 font-normal">
            To go
          </th>
          <td />
          {spans.map((s) => (
            <th key={s.years[0]} scope="col" className="w-20 py-2 text-right font-normal">
              {s.years[0]}–{String(s.years[1]).slice(2)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((d) => {
          const [then, now] = [d.spans[0]!.went[0], d.spans.at(-1)!.went[0]];
          return (
            <tr key={d.distance} className="border-b">
              <th scope="row" className="py-3 font-semibold text-ink">
                {d.distance}
              </th>
              <td aria-hidden className="px-3">
                <span className="relative block h-3">
                  <span
                    className="absolute inset-y-1 bg-accent/30"
                    style={{ left: `${then}%`, right: `${100 - now}%` }}
                  />
                  {[then, now].map((v, i) => (
                    <span
                      key={i}
                      className={`absolute size-3 -translate-x-1/2 rounded-full ${i ? "bg-accent" : "bg-slot-border"}`}
                      style={{ left: `${v}%` }}
                    />
                  ))}
                </span>
              </td>
              {d.spans.map((s) => (
                <td
                  key={s.years[0]}
                  className="py-3 text-right"
                  title={`90% range ${range(s.went)}, of ${s.n.toLocaleString("en-US")}`}
                >
                  <span className="font-bold text-ink">{percent(s.went)}</span>
                  <span className="sr-only">, 90% range {range(s.went)}</span>
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function Page() {
  const data = trends();
  const { league, distance } = data;
  const [first, last] = [league[0]!, league.at(-1)!];
  const label = (s: { season: number }) => ({ key: String(s.season), label: String(s.season) });
  return (
    <>
      <Top
        nav={<Tabs on="/league" />}
        title="Teams go for it far more than they used to"
        cells={[
          { value: percent(first.go), name: String(first.season) },
          { value: percent(last.go), name: String(last.season), tone: "good" },
        ]}
      />
      <Strip>
        <span>Share that went when the model said go</span>
      </Strip>

      <div className="mt-6">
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
      </div>

      <Part
        id="cost"
        title={`Decisions cost teams ${first.gave_up[0] > 1.8 * last.gave_up[0] ? "about half" : "less than"} what they did`}
      >
        <p>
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
      </Part>

      <Part id="distance" title="It grew at every distance">
        <p>How often teams went when the model clearly said go, by yards needed.</p>
        <Distances rows={distance} />
      </Part>

      <Fold title="What to know about these numbers">
        <div className="space-y-3">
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
      </Fold>

      <Fold title="Every season in a table">
        <table className="w-full text-left tabular-nums">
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
      </Fold>
    </>
  );
}
