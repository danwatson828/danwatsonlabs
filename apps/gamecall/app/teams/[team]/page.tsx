import type { Metadata } from "next";
import Link from "next/link";
import { team as teamIn } from "@dwl/gamecall-engine";
import { RangeBar } from "@/components/coaches/range-bar";
import { Trend } from "@/components/coaches/trend";
import { Badge } from "@/components/games/games";
import { between, luckNote, record, share, signed, span, wins } from "@/lib/coach-text";
import { league } from "@/lib/league";
import { preview } from "@/lib/preview";
import { team, trends } from "@/lib/trend-files";
import { places } from "@/lib/trends";

type Props = { params: Promise<{ team: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => trends().teams.map(({ team }) => ({ team }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = team((await params).team)!;
  return preview(`${t.team} decisions`, t.summary, `team=${t.team}`);
}

const LINK = "underline decoration-slot-border underline-offset-4 hover:decoration-accent";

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

export default async function Page({ params }: Props) {
  const t = team((await params).team)!;
  const { ranks } = trends();
  const { all: g, seasons, coaches } = t;
  const reach = Math.max(...seasons.flatMap((s) => [-s.low, s.high]));
  const max = Math.max(...coaches.flatMap((s) => [-s.low, s.high]));
  const names = (s: (typeof seasons)[number]) => s.coaches.map((c) => c.coach).join(", ");
  return (
    <article className="max-w-3xl">
      <Link
        href="/teams"
        className="mt-3 flex min-h-11 w-fit items-center underline underline-offset-4 hover:text-ink"
      >
        All teams
      </Link>
      <h1 className="flex items-center gap-3 font-display text-verdict font-bold text-ink">
        <Badge club={t.team} />
        {teamIn(league, { code: t.team, year: league.season }).name}
      </h1>
      <p className="mt-4 text-lg text-pretty text-ink">{t.summary}</p>

      <div className="mt-8 space-y-10">
        <Part id="seasons" title="Season by season">
          <p>
            Zero is that season&apos;s average team. Bars show the 90% range: where one crosses
            zero, the season can&apos;t be told apart from average.
          </p>
          <Trend
            title="Decision score by season"
            min={-reach}
            max={reach}
            points={seasons.map((s) => ({
              key: String(s.season),
              label: String(s.season),
              value: s.score,
              low: s.low,
              high: s.high,
              text: `${s.season}, ${names(s)}: ${signed(s.score)} points (${between(s.low, s.high)})${ranks ? `, ${places(s)} that season` : ""}`,
            }))}
          />
        </Part>

        <Part id="coaches" title="Who was coaching">
          <p>
            Points a season with this team. The head coach is the decision-maker of record;
            coordinators, analysts and quarterbacks shape these calls too.
          </p>
          <ul>
            {coaches.map((c) => (
              <li
                key={`${c.id}${c.years[0]}`}
                className="grid grid-cols-[1fr_8rem] gap-3 border-t py-3 tabular-nums md:grid-cols-[1fr_14rem]"
              >
                <div>
                  <Link
                    href={`/coaches/${c.id}`}
                    prefetch={false}
                    className={`inline-flex min-h-8 items-center font-display text-xl leading-tight font-semibold text-ink ${LINK}`}
                  >
                    {c.coach}
                  </Link>
                  <span className="block text-sm text-muted-foreground">
                    {span(c.years)} · {record(c)} · {c.n.toLocaleString("en-US")} calls
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-ink">{signed(c.score)}</span>
                  <RangeBar value={c.score} low={c.low} high={c.high} max={max} />
                  <span className="block text-sm text-muted-foreground">
                    {between(c.low, c.high)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Part>

        <Part id="clear" title="When the model was sure">
          <p>
            {t.team} matched the model on {share(g.clear_right, g.clear)} of{" "}
            {g.clear.toLocaleString("en-US")} clear calls, and went for it on{" "}
            {share(g.clear_go_right, g.clear_go)} of the {g.clear_go.toLocaleString("en-US")} where
            going was clearly better. The whole league has got better at this since 1999, so compare
            seasons with{" "}
            <Link href="/league" className={LINK}>
              the league&apos;s trend
            </Link>
            .
          </p>
        </Part>

        <Part id="luck" title="Luck">
          <p>
            These plays turned out <strong className="text-ink">{wins(g.luck)} wins</strong> from
            what the model expected (90% range {wins(g.luck_low)} to {wins(g.luck_high)}).{" "}
            {luckNote(g)} It covers how well the players executed as well as chance, so it
            isn&apos;t a grade and never counts toward the score.
          </p>
        </Part>

        <details className="border-t pt-5">
          <summary className="font-display text-section font-semibold text-ink">
            Every season in a table
          </summary>
          <div className="mt-3 overflow-x-auto" tabIndex={0} role="group" aria-label="Seasons">
            <table className="w-full min-w-140 text-left tabular-nums">
              <thead className="text-sm text-muted-foreground">
                <tr>
                  {["Season", "Coach", "Record", "Decisions", "Clear calls", "Luck, in wins"].map(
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
                  <tr key={s.season} className="border-t">
                    <th scope="row" className="py-2 pr-3 font-normal text-ink">
                      {s.season}
                    </th>
                    <td className="py-2 pr-3">{names(s)}</td>
                    <td className="py-2 pr-3">{record(s)}</td>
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
