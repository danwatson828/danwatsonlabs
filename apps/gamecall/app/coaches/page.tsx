import type { Metadata } from "next";
import Link from "next/link";
import { Board } from "@/components/coaches/board";
import { Tabs } from "@/components/coaches/tabs";
import { Trend } from "@/components/coaches/trend";
import { board } from "@/lib/coach-files";
import { share, wins } from "@/lib/coach-text";
import type { Career } from "@/lib/coaches";
import { preview } from "@/lib/preview";

export const metadata: Metadata = preview(
  "Coaches",
  "NFL head coaches since 1999, graded on fourth downs and on going for two.",
);

function Lucky({ title, list }: { title: string; list: Career[] }) {
  return (
    <div>
      <h3 className="font-display text-xl font-semibold text-ink">{title}</h3>
      <table className="mt-2 w-full text-left tabular-nums">
        <tbody>
          {list.map((c) => (
            <tr key={c.id} className="border-t">
              <th scope="row" className="py-2 font-normal">
                <Link
                  href={`/coaches/${c.id}`}
                  prefetch={false}
                  className="text-ink underline decoration-slot-border underline-offset-4 hover:decoration-accent"
                >
                  {c.coach}
                </Link>
              </th>
              <td className="py-2 pl-3 text-right">
                <span className="font-semibold text-ink">{wins(c.luck)} wins</span>
                <span className="block text-sm text-muted-foreground">
                  {wins(c.luck_low)} to {wins(c.luck_high)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Page() {
  const data = board();
  const judged = data.careers.filter((c) => c.n >= data.ranked_from);
  const lucky = [...judged].sort((a, b) => b.luck - a.luck);
  const depends = Object.values(data.steady).some((s) => s.depends);
  const beat = judged.filter((c) => c.low > 0).length;
  const short = judged.filter((c) => c.high < 0).length;
  const [first, last] = [data.league[0]!, data.league.at(-1)!];
  return (
    <>
      <Tabs on="/coaches" />
      <h1 className="mt-4 font-display text-verdict font-bold text-balance text-ink">
        Which coaches make the best calls?
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-pretty">
        Of {judged.length} head coaches since 1999, {beat} clearly beat the league&apos;s usual
        choices and {short} clearly fell short. 100 points is one win.
      </p>
      {!data.ranks && (
        <p className="mt-3 max-w-2xl rounded-lg bg-low-soft p-4 text-ink">
          No ranks here. Scores didn&apos;t repeat well enough from one season to the next to put
          coaches in order.
        </p>
      )}
      {depends && (
        <p className="mt-3 max-w-2xl rounded-lg bg-low-soft p-4 text-ink">
          The order depends on how close calls are counted. Read the ranges, not the places.
        </p>
      )}

      <Board data={data} />

      <p className="mt-6 max-w-2xl text-sm text-muted-foreground">
        Covers every fourth down and every extra point or two-point choice from 1999 to{" "}
        {data.through}, scored against what the league usually did in the same spot. Overtime until
        the next score wins and most of the last 2:15 of one-score games are left out, because the
        model is weakest there. Coaches with fewer than {data.ranked_from} calls show up only in a
        search. The head coach is listed as the decision-maker of record. Coordinators, analysts and
        quarterbacks shape these calls too.
      </p>

      <section aria-labelledby="luck" className="mt-12">
        <h2 id="luck" className="font-display text-section font-semibold text-ink">
          Who had the most luck?
        </h2>
        <p className="mt-2 max-w-2xl">
          Luck here is how these plays turned out, compared with what the model expected from the
          choice. It includes good and bad execution by the players as well as chance, so it says
          nothing about the coach&apos;s decisions and never counts toward the score.
        </p>
        <div className="mt-4 grid gap-x-12 gap-y-6 md:grid-cols-2">
          <Lucky title="Luckiest" list={lucky.slice(0, 5)} />
          <Lucky title="Unluckiest" list={lucky.slice(-5).reverse()} />
        </div>
      </section>

      <section aria-labelledby="league" className="mt-12 max-w-2xl">
        <h2 id="league" className="font-display text-section font-semibold text-ink">
          Coaches go for it far more than they used to
        </h2>
        <p className="mt-2 mb-4">
          When the model clearly preferred going for it, coaches went{" "}
          {share(first.clear_go_right, first.clear_go)} of the time in {first.season} and{" "}
          {share(last.clear_go_right, last.clear_go)} in {last.season}.
        </p>
        <Trend
          title="Share of clear go calls where the coach went for it, by season"
          min={0}
          max={100}
          points={data.league.map((s) => ({
            key: String(s.season),
            label: String(s.season),
            value: (100 * s.clear_go_right) / s.clear_go,
            text: `${s.season}: went on ${s.clear_go_right} of ${s.clear_go} clear go calls (${share(s.clear_go_right, s.clear_go)})`,
          }))}
        />
        <Link
          href="/league"
          className="mt-2 flex min-h-11 w-fit items-center underline underline-offset-4 hover:text-ink"
        >
          More on how the league changed
        </Link>
      </section>

      <details className="mt-10 max-w-2xl border-t pt-5">
        <summary className="font-display text-section font-semibold text-ink">
          How the grades work
        </summary>
        <div className="mt-4 space-y-3">
          <p>
            <strong className="font-semibold text-ink">Decisions.</strong> For each call, the model
            estimates the chance of winning with every option, using that season&apos;s rules and
            without having seen that game. The score is what the coach&apos;s choice was worth, less
            what the league&apos;s usual choices were worth in that spot that season. 100 points is
            one win. Careers and teams are shown per 160 calls, about a season.
          </p>
          <p>
            <strong className="font-semibold text-ink">It moves with the league.</strong> A coach is
            compared with that season&apos;s league, so doing the same thing while everyone else
            gets bolder lowers the score. Weather isn&apos;t counted, so a call made in snow or wind
            can look worse than it was.
          </p>
          <p>
            <strong className="font-semibold text-ink">Pulled toward average.</strong> Scores from
            few calls are mostly noise, so they move closer to zero. A coach needs{" "}
            {data.ranked_from} calls to be listed. Search finds the rest.
          </p>
          <p>
            <strong className="font-semibold text-ink">Ranges.</strong> The model gives the true
            score a 90% chance of falling inside. A coach whose range includes zero can&apos;t be
            told apart from average, so the list shows a span of ranks instead of one place.
          </p>
          <p>
            <strong className="font-semibold text-ink">Clear calls.</strong> How often the coach
            chose the option the model clearly preferred. Overtime until the next score wins and
            most calls in the last 2:15 of close games never count as clear, because the model is
            weakest there.
          </p>
          <p>
            <strong className="font-semibold text-ink">What could be wrong.</strong> Before 2024,
            teams that kicked when the model preferred going won a little more often than it
            expected, so it may rate going too highly. Cutting every edge for going in half{" "}
            {data.steady.half_go.depends
              ? "changes the order a lot"
              : "leaves the order much the same"}
            .
          </p>
          <p>
            <strong className="font-semibold text-ink">Record.</strong> Games with at least one
            graded call.
          </p>
          <p>
            <strong className="font-semibold text-ink">2026.</strong> This season will be added once
            it&apos;s over.
          </p>
        </div>
      </details>
    </>
  );
}
