import { Th } from "@/components/tip";
import { pts } from "@/lib/briefing";
import type { timingOf } from "@/lib/timing";

/**
 * The same +1 point move made on different dates: fewer games left, less gained, but a surer
 * forecast to decide on. Numbers from lib/timing (common random numbers, 2,000 runs).
 */
export function TimingTable({ t, perGs }: { t: ReturnType<typeof timingOf>; perGs: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="dt">
        <thead>
          <tr>
            <Th tip="The day a move takes effect. Deadline: the first game after Feb 11.">
              Move made
            </Th>
            <Th num tip="This team's games still to play from that date.">
              Games after
            </Th>
            <Th num term="pointValue">
              Wins from +1 pt
            </Th>
            <Th num tip="Change in top-6 odds from the same +1 point per game, starting that date.">
              Top-6 odds
            </Th>
            <Th num term="miss">
              Forecast miss then
            </Th>
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r) => (
            <tr key={r.label}>
              <td className="font-semibold">{r.label}</td>
              <td className="num">{r.gamesAfter}</td>
              <td className="num">{pts(r.wins)}</td>
              <td className="num">{pts(100 * r.playoff)} pts</td>
              <td className="num">±{r.miss.toFixed(1)} wins</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t px-2.5 py-1.5 text-footer text-muted-foreground">
        +1 point a game is about what a rotation player projecting {(1 / perGs).toFixed(1)} Game
        Score better than the one replaced adds.{" "}
        {t.perWeek > 0 &&
          `Each week of waiting gives up about ${t.perWeek.toFixed(2)} wins of that move, while the forecast gets surer.`}
      </p>
    </div>
  );
}
