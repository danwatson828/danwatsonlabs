/**
 * Where a player's projection sits among every projected player: the league's spread as a
 * band of quartiles, his likely range as a bar, and his projection as a tick. Hover any part
 * for the words. `dist` is every projected Game Score, sorted ascending.
 */
export function RangeStrip({
  value,
  low,
  high,
  dist,
  last,
}: {
  value: number;
  low?: number;
  high?: number;
  dist: number[];
  last?: number;
}) {
  const min = Math.min(dist[0] ?? 0, low ?? value, last ?? value);
  const max = Math.max(dist.at(-1) ?? 30, high ?? value, last ?? value);
  const x = (v: number) => `${((v - min) / (max - min)) * 100}%`;
  const q = (p: number) => dist[Math.min(dist.length - 1, Math.floor(p * dist.length))] ?? 0;
  const better = dist.filter((d) => d < value).length / Math.max(1, dist.length);
  return (
    <div className="flex flex-col gap-1">
      <div
        className="relative h-5"
        role="img"
        aria-label={`Projection ${value.toFixed(1)}, better than ${Math.round(better * 100)}% of players`}
      >
        <div className="absolute inset-x-0 top-2 h-1 rounded-sm bg-slot" />
        <div
          className="absolute top-2 h-1 bg-ink/15"
          style={{ left: x(q(0.25)), width: `calc(${x(q(0.75))} - ${x(q(0.25))})` }}
          title={`Middle half of the league: ${q(0.25).toFixed(1)} to ${q(0.75).toFixed(1)}`}
        />
        <div
          className="absolute top-2 h-1 w-px bg-ink/40"
          style={{ left: x(q(0.9)) }}
          title={`Top 10% of the league starts at ${q(0.9).toFixed(1)}`}
        />
        {low !== undefined && high !== undefined && (
          <div
            className="absolute top-1 h-3 rounded-sm bg-series-1/35"
            style={{ left: x(low), width: `calc(${x(high)} - ${x(low)})` }}
            title={`Likely range ${low.toFixed(1)}–${high.toFixed(1)}: in the backtest, 8 in 10 players finished inside a range this wide`}
          />
        )}
        {last !== undefined && (
          <div
            className="absolute top-1 size-3 -translate-x-1/2 rounded-full border-2 border-ink/50 bg-panel"
            style={{ left: x(last) }}
            title={`Last season: ${last.toFixed(1)}`}
          />
        )}
        <div
          className="absolute top-0 h-5 w-0.5 -translate-x-1/2 bg-series-1"
          style={{ left: x(value) }}
          title={`Projection: ${value.toFixed(1)}`}
        />
      </div>
      <div className="flex justify-between text-[0.625rem] text-muted-foreground">
        <span>{min.toFixed(0)}</span>
        <span>
          Better than{" "}
          <strong className="text-ink">
            {better >= 0.995 ? ">99" : better <= 0.005 ? "<1" : Math.round(better * 100)}%
          </strong>{" "}
          of {dist.length} players
        </span>
        <span>{max.toFixed(0)}</span>
      </div>
    </div>
  );
}

/** One-line definitions shown on hover wherever these numbers appear. */
export const DEFINE = {
  gs: "Projected Game Score per game next season. Game Score (Hollinger) rolls a box score into one number: about 10 is a solid starter, 20+ a star.",
  range:
    "Likely range: in the backtest, 8 in 10 players' actual seasons landed inside a range this wide around their projection.",
  worth:
    "What his projected production would earn on this season's market, from a fit of salary on Game Score.",
  surplus:
    "Worth minus pay over the seasons left on his deal. Positive: he returns more than he costs.",
  rank: "Rank by projection among every player with NBA minutes in the last three seasons.",
};
