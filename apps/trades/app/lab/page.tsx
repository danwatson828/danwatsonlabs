import type { Metadata } from "next";
import { LeagueSim } from "@/components/sim";
import { TeamMark } from "@/components/team-mark";
import { one, Panel, Stat } from "@/components/ui";
import {
  BY_AGE,
  CALIBRATION,
  MISS_BINS,
  MISSES,
  NET_FIT,
  NET_POINTS,
  RETRO,
  SIM_MODEL,
  SIM_TEAMS,
  TEAM_SCATTER,
  WIN_FIT,
  WIN_POINTS,
} from "@/lib/model-lab";
import { BACKTEST, BACKTEST_NO_AGE, seasonLabel, STATS_SOURCE } from "@/lib/players";

export const metadata: Metadata = { title: "Model lab · Front Office" };

const signed1 = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;

export default function LabPage() {
  const gain = 1 - BACKTEST.modelMae / BACKTEST.baselineMae;
  const season = seasonLabel(BACKTEST.season);
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-title font-semibold tracking-tight text-ink">Model lab</h1>
        <p className="text-footer text-muted-foreground">
          Every check reruns at build time on {STATS_SOURCE.name}, {STATS_SOURCE.seasons.join(", ")}
          . Nothing is tuned by hand.
        </p>
      </div>

      <div className="panel grid grid-cols-2 gap-3 p-2.5 md:grid-cols-4">
        <Stat
          label={`Player miss, ${season}`}
          value={`${BACKTEST.modelMae.toFixed(2)} GS`}
          sub={`vs ${BACKTEST.baselineMae.toFixed(2)} repeating last season (${Math.round(gain * 100)}% better)`}
          tone="good"
        />
        <Stat
          label="80% range, out of sample"
          value={`${Math.round(CALIBRATION.coverage * 100)}%`}
          sub={`Range set on ${seasonLabel(CALIBRATION.fromSeason)}, tested on ${seasonLabel(CALIBRATION.onSeason)} · target 80%`}
          tone={Math.abs(CALIBRATION.coverage - 0.8) <= 0.05 ? "good" : "low"}
        />
        <Stat
          label="Wins from net rating"
          value={`R² ${WIN_FIT.r2.toFixed(2)}`}
          sub={`${WIN_POINTS} team-seasons · ±${WIN_FIT.residSd.toFixed(1)} wins`}
        />
        <Stat
          label={`Team wins, ${season} retro`}
          value={`${RETRO.mae.toFixed(1)} off`}
          sub={`vs ${RETRO.naiveMae.toFixed(1)} guessing 41 for everyone`}
          tone={RETRO.mae < RETRO.naiveMae ? "good" : "low"}
        />
      </div>

      <LeagueSim teams={SIM_TEAMS} model={SIM_MODEL} />

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title={`Player misses, ${season}`} bodyClass="p-2.5">
          <MissHistogram />
          <p className="pt-1 text-footer text-muted-foreground">
            Actual minus projected Game Score for {MISSES.length} players with 500+ minutes,
            projected only from the seasons before. The simulator draws from exactly these misses.
            Shaded: the 80% range set a season earlier ({signed1(CALIBRATION.low)} to{" "}
            {signed1(CALIBRATION.high)}); {Math.round(CALIBRATION.belowShare * 100)}% fell below it
            and {Math.round(CALIBRATION.aboveShare * 100)}% above.
          </p>
        </Panel>

        <Panel title="Miss by age">
          <table className="dt">
            <thead>
              <tr>
                <th>Age</th>
                <th className="num">n</th>
                <th className="num" title="Mean absolute miss, model">
                  Model
                </th>
                <th className="num" title="Mean absolute miss, repeating last season">
                  Naive
                </th>
                <th
                  className="num"
                  title="Average actual minus projected: + means the model was too low"
                >
                  Bias
                </th>
              </tr>
            </thead>
            <tbody>
              {BY_AGE.map((b) => (
                <tr key={b.label}>
                  <td>{b.label}</td>
                  <td className="num text-muted-foreground">{b.n}</td>
                  <td className={`num ${b.model <= b.naive ? "text-accent" : "text-low"}`}>
                    {b.model.toFixed(2)}
                  </td>
                  <td className="num">{b.naive.toFixed(2)}</td>
                  <td className="num">{signed1(b.bias)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-2.5 py-2 text-footer text-muted-foreground">
            Without the age curve the overall miss was {BACKTEST_NO_AGE.modelMae.toFixed(2)}. Green:
            the model beats repeating last season for that group.
          </p>
        </Panel>

        <Panel title="Roster strength → net rating" bodyClass="p-2.5">
          <Scatter />
          <p className="pt-1 text-footer text-muted-foreground">
            Each dot is a team in {season}: its top 8 players&apos; projections made before the
            season, against its net rating. Fit: net = {NET_FIT.b.toFixed(2)} × strength{" "}
            {NET_FIT.a < 0 ? "−" : "+"} {Math.abs(NET_FIT.a).toFixed(1)}, R² {NET_FIT.r2.toFixed(2)}
            , scatter ±{NET_FIT.residSd.toFixed(1)}. The scatter goes into every simulated season,
            less the part the player misses already explain (±{TEAM_SCATTER.toFixed(1)} left): what
            the roster sum can&apos;t see, like fit, coaching and injuries.
          </p>
        </Panel>
      </div>

      <Panel
        title={`Retro check: ${season} wins, forecast from preseason projections`}
        bodyClass="overflow-x-auto"
      >
        <table className="dt">
          <thead>
            <tr>
              <th>Team</th>
              <th className="num">Strength</th>
              <th className="num">Forecast</th>
              <th className="num">Actual</th>
              <th className="num">Miss</th>
            </tr>
          </thead>
          <tbody>
            {RETRO.rows
              .toSorted((a, b) => Math.abs(b.wins - b.predicted) - Math.abs(a.wins - a.predicted))
              .map((r) => (
                <tr key={r.code}>
                  <td>
                    <TeamMark code={r.code} />
                  </td>
                  <td className="num">{one(r.strength)}</td>
                  <td className="num">{r.predicted.toFixed(0)}</td>
                  <td className="num">{r.wins}</td>
                  <td className={`num ${Math.abs(r.wins - r.predicted) > 10 ? "text-low" : ""}`}>
                    {signed1(r.wins - r.predicted)}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        <p className="px-2.5 py-2 text-footer text-muted-foreground">
          In-sample: the net-rating line was fitted on these same teams, so this flatters the model.
          Biggest misses first. Each player counts for the team he played the most minutes for that
          season.
        </p>
      </Panel>

      <details className="max-w-3xl text-footer text-muted-foreground">
        <summary className="cursor-pointer text-link text-ink">Method and limits</summary>
        <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5">
          <li>
            Player projection: per-minute production over three seasons weighted 3-2-1, regressed
            toward league average with 500 minutes, then one year of aging. Game Score per game
            (Hollinger).
          </li>
          <li>Team strength: the top 8 projected players on today&apos;s books, summed.</li>
          <li>
            One simulated season: every rotation player&apos;s level = projection + a miss drawn at
            random from the {MISSES.length} real misses above; strength → net rating by the fitted
            line, plus normal noise for the scatter the player misses don&apos;t explain; net rating
            → expected wins (wins = {WIN_FIT.a.toFixed(1)} + {WIN_FIT.b.toFixed(2)} × net); 82 games
            played as coin flips at that rate.
          </li>
          <li>
            Standings: by wins within each conference, ties broken at random. Seeds 1–6 playoffs,
            7–10 play-in.
          </li>
          <li>
            Not modeled: injuries beyond what the misses already contain, minutes changes, schedule
            strength, in-season trades. Treat ranges as the floor of the real uncertainty.
          </li>
          <li>
            Seeded: the same seed and run count reproduce a result exactly. Engine tests:
            packages/player-model/src/sim.test.ts.
          </li>
        </ol>
      </details>
    </div>
  );
}

function MissHistogram() {
  const max = Math.max(...MISS_BINS.map((b) => b.n));
  const W = 12;
  const H = 80;
  const x = (v: number) => (v + 8) * W;
  return (
    <svg
      viewBox={`0 0 ${17 * W} ${H + 14}`}
      className="w-full"
      role="img"
      aria-label="Histogram of player misses"
    >
      <rect
        x={x(CALIBRATION.low) + W / 2}
        y={0}
        width={(CALIBRATION.high - CALIBRATION.low) * W}
        height={H}
        className="fill-slot"
      />
      {MISS_BINS.map((b) => {
        const h = (b.n / max) * H;
        return (
          <rect
            key={b.at}
            x={x(b.at) + 1}
            y={H - h}
            width={W - 2}
            height={h}
            className="fill-series-1"
          >
            <title>{`${b.at >= 0 ? "+" : ""}${b.at} GS: ${b.n} players`}</title>
          </rect>
        );
      })}
      <line
        x1={x(0) + W / 2}
        x2={x(0) + W / 2}
        y1={0}
        y2={H}
        className="stroke-ink"
        strokeDasharray="2 2"
      />
      {[-8, -4, 0, 4, 8].map((v) => (
        <text
          key={v}
          x={x(v) + W / 2}
          y={H + 11}
          textAnchor="middle"
          className="fill-muted-foreground text-[8px]"
        >
          {v > 0 ? `+${v}` : v}
        </text>
      ))}
    </svg>
  );
}

function Scatter() {
  const xs = NET_POINTS.map((p) => p.strength);
  const ys = NET_POINTS.map((p) => p.net);
  const [x0, x1] = [Math.min(...xs) - 2, Math.max(...xs) + 2];
  const [y0, y1] = [Math.min(...ys) - 2, Math.max(...ys) + 2];
  const W = 220;
  const H = 130;
  const sx = (v: number) => ((v - x0) / (x1 - x0)) * W;
  const sy = (v: number) => H - ((v - y0) / (y1 - y0)) * H;
  return (
    <svg
      viewBox={`-4 -4 ${W + 8} ${H + 18}`}
      className="w-full"
      role="img"
      aria-label="Roster strength against net rating"
    >
      <line x1={0} x2={W} y1={sy(0)} y2={sy(0)} className="stroke-border" />
      <line
        x1={sx(x0)}
        x2={sx(x1)}
        y1={sy(NET_FIT.a + NET_FIT.b * x0)}
        y2={sy(NET_FIT.a + NET_FIT.b * x1)}
        className="stroke-ink/60"
        strokeDasharray="3 2"
      />
      {NET_POINTS.map((p) => (
        <circle
          key={p.code}
          cx={sx(p.strength)}
          cy={sy(p.net)}
          r={3}
          className="fill-series-1 stroke-panel"
          strokeWidth={1}
        >
          <title>{`${p.code}: strength ${p.strength.toFixed(1)}, net ${p.net.toFixed(1)}, ${p.wins} wins`}</title>
        </circle>
      ))}
      <text x={0} y={H + 12} className="fill-muted-foreground text-[8px]">
        weaker roster
      </text>
      <text x={W} y={H + 12} textAnchor="end" className="fill-muted-foreground text-[8px]">
        stronger roster →
      </text>
      <text x={2} y={sy(0) - 3} className="fill-muted-foreground text-[8px]">
        net 0
      </text>
    </svg>
  );
}
