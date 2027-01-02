import type { Metadata } from "next";
import results from "../../../../data/gameto11/real/results.json";

export const metadata: Metadata = {
  title: "52 real one-on-one games · Game to 11",
  description:
    "Unrivaled's one-on-one tournaments, run through the same math as Game to 11. It called 27 of 52.",
};

const { summary, games } = results;
const sure = summary.favorites.slice(1);
const sureGames = sure.reduce((n, f) => n + f.games, 0);
const sureWon = sure.reduce((n, f) => n + f.won, 0);
const CALLS = [
  ["This app's math", summary.model],
  ["Player with the better season", summary.season],
  ["Higher seed", summary.seed],
] as const;
const ROUND: Record<string, string> = { "1": "First round", "2": "Second round" };

export default function Page() {
  return (
    <div className="mx-auto max-w-3xl px-3 pb-12 sm:px-6">
      <h1 className="pt-4 font-display text-title">52 real one-on-one games</h1>
      <p className="mt-3 text-lead">
        Unrivaled, the women&apos;s league, has held two televised one-on-one tournaments. I ran all{" "}
        {summary.games} games through the same math this app uses, with the tournament&apos;s rules.
        It picked the winner in{" "}
        <strong className="text-ink">
          {summary.model.right} of {summary.model.games}
        </strong>
        . A coin flip would get 26.
      </p>

      <section aria-labelledby="calls" className="cel mt-6 p-4">
        <h2 id="calls" className="text-heading font-bold">
          Winners called
        </h2>
        <ul className="mt-2">
          {CALLS.map(([name, { right, games }]) => (
            <li
              key={name}
              className="flex justify-between gap-4 border-b border-line py-2 last:border-0"
            >
              <span>{name}</span>
              <span className="font-bold whitespace-nowrap text-ink tabular-nums">
                {right} of {games}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="means" className="mt-8 space-y-3">
        <h2 id="means" className="text-heading font-bold">
          What that says
        </h2>
        <p>
          The math is probably too sure of itself. If its chances were exactly right, it would have
          called about {summary.expected.right}. It would land on {summary.model.right} or fewer
          only about {Math.round(100 * summary.expected.orFewer)}% of the time. Season stats did no
          better, so a one-on-one game may just be hard to call.
        </p>
        <p>
          When it gave someone 65% or more, she won {sureWon} of {sureGames}. Aaliyah Edwards beat
          it most: as the No. 8 seed in 2025 she shut out Breanna Stewart 12–0 and reached the
          final.
        </p>
        <p>
          These are WNBA players, rated against their own league from box scores. Hand-rated stars,
          signature moves and mental ratings weren&apos;t part of it. I didn&apos;t change the math
          afterward to fit these games.
        </p>
      </section>

      {["2026", "2025"].map((event) => {
        const own = games.filter((g) => g.event === event);
        return (
          <section key={event} aria-labelledby={`e${event}`} className="mt-10">
            <h2 id={`e${event}`} className="text-heading font-bold">
              {event} tournament
            </h2>
            <p className="text-sm">Winner first. The chance is what the app gave the winner.</p>
            <table className="mt-2 w-full border-collapse text-left">
              <thead className="sr-only">
                <tr>
                  <th scope="col">Winner and loser</th>
                  <th scope="col">Score</th>
                  <th scope="col">Chance the app gave the winner</th>
                </tr>
              </thead>
              <tbody>
                {own.map((g, i) => (
                  <tr key={i} className="border-b border-line">
                    <td className="py-2 pr-2">
                      <span className="block leading-tight font-bold text-ink">{g.winner}</span>
                      <span className="block text-sm leading-tight">
                        beat {g.loser}
                        <span className="max-sm:hidden"> · {ROUND[g.round] ?? g.round}</span>
                      </span>
                    </td>
                    <td className="px-2 text-right whitespace-nowrap tabular-nums">
                      {g.score ? `${g.score[0]}–${g.score[1]}` : "Won"}
                    </td>
                    <td
                      className={`w-16 text-right tabular-nums ${g.chance > 0.5 ? "font-bold text-ink" : ""}`}
                    >
                      {Math.round(g.chance * 100)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}

      <p className="mt-8 text-sm">
        Walkovers and byes are left out. Twos and threes, first to 11, keep the ball after a make,
        with shorter games in the finals. Scores come from CBS Sports, Bleacher Report and
        Unrivaled; stats come from ESPN, using only seasons finished before each tournament. Reports
        disagree on the last game of the 2025 final (8–0 or 9–0), and none gives the score of the
        last one in 2026.
      </p>
      {/* A full load on purpose, like the logo: it starts the game clean. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a
        href="/"
        className="mt-6 inline-flex min-h-11 items-center text-lg font-bold text-ink underline underline-offset-4"
      >
        Pick two players
      </a>
    </div>
  );
}
