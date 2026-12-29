import type { Metadata } from "next";
import Link from "next/link";
import { Decisions } from "@/components/coaches/decisions";
import { RangeBar } from "@/components/coaches/range-bar";
import { Trend } from "@/components/coaches/trend";
import { board, coach, coachIds } from "@/lib/coach-files";
import { between, luckNote, record, share, signed, span, takeaway, wins } from "@/lib/coach-text";

type Props = { params: Promise<{ id: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => coachIds().map((id) => ({ id }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${coach((await params).id).coach} · Gamecall (preview)` };
}

const PLAYS = [
  ["go", "Fourth downs converted"],
  ["field_goal", "Field goals made"],
  ["extra_point", "Extra points made"],
  ["two_point", "Two-point tries made"],
] as const;
const LUCK = [
  ["go", "Going for it"],
  ["field_goal", "Field goals"],
  ["punt", "Punts"],
  ["try", "Extra points and two-point tries"],
] as const;

function Part(p: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={p.id} className="space-y-4 border-t pt-6">
      <h2 id={p.id} className="font-display text-section font-semibold text-ink">
        {p.title}
      </h2>
      {p.children}
    </section>
  );
}
function Fact({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{children}</dt>
      <dd className="font-display text-3xl font-semibold text-ink tabular-nums">{value}</dd>
    </div>
  );
}

export default async function Page({ params }: Props) {
  const c = coach((await params).id);
  const all = board();
  const listed = all.careers.find((x) => x.id === c.id)!;
  const { career: g, seasons } = c.all;
  const judged = all.careers.filter((x) => x.n >= all.ranked_from);
  const max = Math.max(...judged.flatMap((x) => [-x.low, x.high]), -g.low, g.high);
  const reach = Math.max(...seasons.flatMap((s) => [-s.low, s.high]));
  const luckReach = Math.max(...seasons.map((s) => Math.abs(s.luck)), 50);
  const label = (s: { season: number; team: string }) => `${s.season} ${s.team}`;
  return (
    <article className="max-w-3xl">
      <Link
        href="/coaches"
        className="mt-3 flex min-h-11 w-fit items-center underline underline-offset-4 hover:text-ink"
      >
        All coaches
      </Link>
      <h1 className="font-display text-verdict font-bold text-ink">{c.coach}</h1>
      <p className="mt-1 text-muted-foreground">
        {listed.teams.join(", ")} · {span(listed.years)} · {record(g)}
      </p>
      <p className="mt-4 text-lg text-pretty text-ink">
        {takeaway(c.coach, g, { on: all.ranks, from: all.ranked_from, of: judged.length })}
      </p>

      <div className="mt-8 space-y-10">
        <Part id="decisions" title="Decisions">
          <div>
            <RangeBar value={g.score} low={g.low} high={g.high} max={max} />
            <div className="mt-1 flex justify-between text-sm text-muted-foreground">
              <span>Worse than usual</span>
              <span>Better than usual</span>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
            <Fact value={share(g.clear_right, g.clear)}>
              Matched the model on {g.clear.toLocaleString("en-US")} clear calls
            </Fact>
            <Fact value={g.clear_go ? `${g.clear_go_right} of ${g.clear_go}` : "None"}>
              Went when going was clear
            </Fact>
            <Fact value={share(g.went, g.fourths)}>
              Went on fourth down. The usual in the same spots: {share(g.went_usual, g.fourths)}
            </Fact>
            <Fact value={signed(g.swing)}>
              Points a game gained on the other coach by deciding better
            </Fact>
          </dl>
          <div>
            <h3 className="mb-2 font-semibold text-ink">Season by season</h3>
            <Trend
              title="Decision score by season"
              min={-reach}
              max={reach}
              points={seasons.map((s) => ({
                key: label(s),
                label: String(s.season),
                value: s.score,
                low: s.low,
                high: s.high,
                text: `${label(s)}: ${signed(s.score)} points (${between(s.low, s.high)}) on ${s.n} calls`,
              }))}
            />
          </div>
        </Part>

        {(c.best.length > 0 || c.costly.length > 0) && (
          <Part id="calls" title="Biggest calls">
            <p>From clear calls only. How each one turned out had no part in choosing them.</p>
            <div className="grid gap-8 md:grid-cols-2">
              <Decisions title="Best" list={c.best} by="over" />
              <Decisions title="Most costly" list={c.costly} by="cost" />
            </div>
          </Part>
        )}

        <Part id="outcomes" title="Outcomes">
          <p>
            What happened, whoever deserves the credit: {record(g)} in graded games. Expected is
            what an average team would have made from the same spots.
          </p>
          <table className="w-full text-left tabular-nums">
            <thead className="text-sm text-muted-foreground">
              <tr>
                <td />
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  Made
                </th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  Expected
                </th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  Tries
                </th>
              </tr>
            </thead>
            <tbody>
              {PLAYS.map(([key, name]) => (
                <tr key={key} className="border-t">
                  <th scope="row" className="py-2 font-normal">
                    {name}
                  </th>
                  <td className="py-2 pl-3 text-right font-semibold text-ink">
                    {g[`${key}_made`]}
                  </td>
                  <td className="py-2 pl-3 text-right">{Math.round(g[`${key}_expected`])}</td>
                  <td className="py-2 pl-3 text-right">{g[`${key}_tried`]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Part>

        <Part id="luck" title="Luck">
          <p>
            These plays turned out <strong className="text-ink">{wins(g.luck)} wins</strong> from
            what the model expected (90% range {wins(g.luck_low)} to {wins(g.luck_high)}).{" "}
            {luckNote(g)} It covers how well the players executed as well as chance, so it
            isn&apos;t a grade.
          </p>
          <ul className="tabular-nums">
            {LUCK.map(([key, name]) => (
              <li key={key} className="flex justify-between gap-4 border-t py-2">
                {name}
                <span className="font-semibold text-ink">{wins(g[`luck_${key}`])}</span>
              </li>
            ))}
          </ul>
          <div>
            <h3 className="mb-2 font-semibold text-ink">Season by season</h3>
            <Trend
              title="Luck by season"
              min={-luckReach}
              max={luckReach}
              points={seasons.map((s) => ({
                key: label(s),
                label: String(s.season),
                value: s.luck,
                low: s.luck_low,
                high: s.luck_high,
                text: `${label(s)}: ${wins(s.luck)} wins (${wins(s.luck_low)} to ${wins(s.luck_high)})`,
              }))}
            />
          </div>
        </Part>

        <details className="border-t pt-5">
          <summary className="font-display text-section font-semibold text-ink">
            Every season in a table
          </summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-120 text-left tabular-nums">
              <thead className="text-sm text-muted-foreground">
                <tr>
                  {["Season", "Record", "Calls", "Decisions", "Clear calls", "Luck, in wins"].map(
                    (h) => (
                      <th key={h} scope="col" className="py-2 pr-3 font-medium">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {[...seasons].reverse().map((s) => (
                  <tr key={label(s)} className="border-t">
                    <th scope="row" className="py-2 pr-3 font-normal text-ink">
                      {label(s)}
                    </th>
                    <td className="py-2 pr-3">{record(s)}</td>
                    <td className="py-2 pr-3">{s.n}</td>
                    <td className="py-2 pr-3">
                      {signed(s.score)}{" "}
                      <span className="text-sm text-muted-foreground">
                        ({between(s.low, s.high)})
                      </span>
                    </td>
                    <td className="py-2 pr-3">
                      {s.clear_right} of {s.clear}
                    </td>
                    <td className="py-2 pr-3">{wins(s.luck)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </article>
  );
}
