import { spreadAfter } from "@dwl/player-model/fit";
import type { Metadata } from "next";
import Link from "next/link";
import { trust } from "@/lib/home";
import { ReliabilityChart } from "@/components/reliability-chart";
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
  RETRO_BY_SEASON,
  SIM_MODEL,
  SIM_TEAMS,
  STRENGTH_TRIALS,
  TEAM_SCATTER,
  WIN_FIT,
  WIN_POINTS,
} from "@/lib/model-lab";
import {
  BACKTEST,
  BACKTEST_V0,
  PROJECTION_BY_SEASON,
  RANGE,
  ROLLING,
  seasonLabel,
  STATS_SOURCE,
} from "@/lib/players";
import { booksOf, TEAMS } from "@/lib/league";
import {
  ABSENCE_CHECK,
  REST_CHECK,
  REST_COST,
  ABSENCE_COST,
  ABSENCES,
  BACKTEST as SEASON_BACKTEST,
  CHAMPIONS,
  DRIFT,
  MODEL,
  PER_GS,
  PLAYER_SD,
  PRIOR_COEF,
  PRIOR_R2,
  POSTSEASON_BACKTEST,
  PLAYOFFS_SOURCE,
  RELIABILITY,
  PRIOR_SD,
  PRIOR_STRENGTH_SD,
  REPLAY_SEASONS,
  ROTATION_CHECK,
  SEASON,
} from "@/lib/season";
import { Th } from "@/components/tip";
import { ViewTabs } from "@/components/view-tabs";

export const metadata: Metadata = { title: "Model lab · Front Office" };

const LAST_SEASON = BACKTEST.season;
const signed1 = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;

/** The replay checkpoint closest to how far into this season we are. */
function nearest() {
  const perTeam = Math.round((2 * SEASON.played) / 30);
  const near = SEASON_BACKTEST.reduce((best, r) =>
    Math.abs(r.at - perTeam) < Math.abs(best.at - perTeam) ? r : best,
  );
  return { perTeam, near };
}

function Trust({ figure, title, text }: { figure: string; title: string; text: string }) {
  return (
    <li className="flex flex-col gap-1">
      <h2 className="text-link font-semibold text-ink">{title}</h2>
      <p className="text-figure font-semibold tabular-nums text-accent">{figure}</p>
      <p className="text-link text-body">{text}</p>
    </li>
  );
}

export default function LabPage() {
  const { near } = nearest();
  const t = trust();
  const gain = 1 - BACKTEST.modelMae / BACKTEST.baselineMae;
  const season = seasonLabel(BACKTEST.season);
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <section className="panel flex flex-col gap-4 p-3 md:p-5" aria-labelledby="trust">
        <div className="flex flex-col gap-1.5">
          <p className="label">Model lab</p>
          <h1 id="trust" className="text-title font-semibold text-balance text-ink">
            Forecast accuracy on past seasons
          </h1>
          <p className="max-w-[70ch] text-lead text-body">
            We ran every forecast on past seasons it had never seen, then checked it against what
            happened. Here&apos;s how it did, and where it falls short.
          </p>
        </div>
        <ul className="grid gap-4 border-t pt-4 md:grid-cols-3">
          <Trust
            figure={`±${one(near.model)} wins`}
            title="Team wins"
            text={`${near.at} games into a season, about where we are now, the forecast missed the final win total by ${one(near.model)} on average. ${near.pace === undefined ? "" : `Just going by their record so far missed by ${one(near.pace)}.`}`}
          />
          <Trust
            figure={`${Math.round(near.coverage * 100)}% of the time`}
            title="Forecast ranges"
            text={`We say 8 in 10 seasons should land in the range. At this point in past seasons, ${Math.round(near.coverage * 100)}% did, so it's ${near.coverage >= 0.8 ? "a little wider than it needs to be" : "a little too narrow"}.`}
          />
          <Trust
            figure={`${Math.round((1 - t.playerMiss! / t.playerRepeatMiss!) * 100)}% closer`}
            title="Player projections"
            text={`Over ${t.playerSeasons} past seasons, projections missed by ${t.playerMiss!.toFixed(2)} Game Score a game. Assuming everyone repeats last year missed by ${t.playerRepeatMiss!.toFixed(2)}.`}
          />
        </ul>
        <div className="border-t pt-4">
          <h2 className="text-link font-semibold text-ink">What isn&apos;t included</h2>
          <p className="max-w-[70ch] text-link text-body">
            Most defense, coaching, and trades that haven&apos;t happened yet. Roster fit is shown
            on team pages but not counted in wins. It knows who&apos;s on the injury report today,
            not who gets hurt tomorrow. And one season is only 82 games, so luck alone moves a team
            by several wins.
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-baseline justify-between gap-2 pt-2">
        <h2 className="text-heading font-semibold text-ink">Full results</h2>
        <p className="text-footer text-muted-foreground">
          {STATS_SOURCE.name}, {STATS_SOURCE.seasons[0]} to {STATS_SOURCE.seasons.at(-1)}.{" "}
          <Link href="/lab/bakeoff" className="underline">
            How it does against other models →
          </Link>
        </p>
      </div>

      <ViewTabs
        label="Model lab views"
        views={[
          { id: "season", label: "In season", content: <InSeason /> },
          {
            id: "preseason",
            label: "Preseason sim",
            content: <LeagueSim teams={SIM_TEAMS} model={SIM_MODEL} />,
          },
          {
            id: "players",
            label: "Player model",
            content: (
              <>
                <div className="panel grid grid-cols-2 gap-3 p-2.5 md:grid-cols-4">
                  <Stat
                    label={`Player miss, ${season}`}
                    value={`${BACKTEST.modelMae.toFixed(2)} GS`}
                    sub={`${Math.round(gain * 100)}% closer than repeating last season (${BACKTEST.baselineMae.toFixed(2)}); our older model missed by ${BACKTEST_V0.modelMae.toFixed(2)}`}
                    tone="good"
                  />
                  <Stat
                    label="80% range, how often it held"
                    value={`${Math.round(CALIBRATION.mean * 100)}%`}
                    sub={`Share of players who landed inside it, over ${ROLLING.length} seasons. Should be 80%. In ${season}: ${Math.round(CALIBRATION.coverage * 100)}%`}
                    tone={Math.abs(CALIBRATION.mean - 0.8) <= 0.03 ? "good" : "low"}
                  />
                  <Stat
                    label="Wins from net rating"
                    value={`R² ${WIN_FIT.r2.toFixed(2)}`}
                    sub={`How much of a team's wins its scoring margin explains, over ${WIN_POINTS} team-seasons (±${WIN_FIT.residSd.toFixed(1)} wins)`}
                  />
                  <Stat
                    label={`Team wins, ${season}`}
                    value={`${RETRO.mae.toFixed(1)} off`}
                    sub={`Average miss, set before the season. Guessing 41 wins for everyone misses by ${RETRO.naiveMae.toFixed(1)}`}
                    tone={RETRO.mae < RETRO.naiveMae ? "good" : "low"}
                  />
                </div>

                <div className="grid gap-3 lg:grid-cols-3">
                  <Panel title={`Player misses, ${season}`} bodyClass="p-2.5">
                    <MissHistogram />
                    <p className="pt-1 text-footer text-muted-foreground">
                      Actual minus projected Game Score for {MISSES.length} players with 500+
                      minutes, projected only from the seasons before. Shaded: the 80% range set
                      from every season before ({signed1(CALIBRATION.low)} to{" "}
                      {signed1(CALIBRATION.high)}); {Math.round(CALIBRATION.belowShare * 100)}% fell
                      below it and {Math.round(CALIBRATION.aboveShare * 100)}% above. The simulator
                      draws from all {RANGE.n.toLocaleString()} pooled misses.
                    </p>
                  </Panel>

                  <Panel title="Miss by age">
                    <table className="dt">
                      <thead>
                        <tr>
                          <Th tip="Player age that season.">Age</Th>
                          <Th num tip="Player-seasons in the backtest at that age.">
                            n
                          </Th>
                          <Th num tip="Mean absolute miss, model">
                            Model
                          </Th>
                          <Th num tip="Mean absolute miss, repeating last season">
                            Naive
                          </Th>
                          <Th
                            num
                            tip="Average actual minus projected: + means the model was too low"
                          >
                            Bias
                          </Th>
                        </tr>
                      </thead>
                      <tbody>
                        {BY_AGE.map((b) => (
                          <tr key={b.label}>
                            <td>{b.label}</td>
                            <td className="num text-muted-foreground">{b.n}</td>
                            <td
                              className={`num ${b.model <= b.naive ? "text-accent" : "text-low"}`}
                            >
                              {b.model.toFixed(2)}
                            </td>
                            <td className="num">{b.naive.toFixed(2)}</td>
                            <td className="num">{signed1(b.bias)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="px-2.5 py-2 text-footer text-muted-foreground">
                      Ridge projection, fitted only on seasons before. The 3-2-1 projection with the
                      age curve it replaced missed by {BACKTEST_V0.modelMae.toFixed(2)}. Green: the
                      model beats repeating last season for that group.
                    </p>
                  </Panel>

                  <Panel title="Roster strength → net rating" bodyClass="p-2.5">
                    <Scatter />
                    <p className="pt-1 text-footer text-muted-foreground">
                      Each dot is a team-season, {NET_POINTS.length} in all ({season} in blue): its
                      top 8 players&apos; projections made before the season, measured against that
                      season&apos;s league average, against its net rating. Fit: net ={" "}
                      {NET_FIT.b.toFixed(2)} × strength, R² {NET_FIT.r2.toFixed(2)}, scatter ±
                      {NET_FIT.residSd.toFixed(1)}. The scatter goes into every simulated season,
                      less the part the player misses already explain (±
                      {TEAM_SCATTER.toFixed(1)} left): what the roster sum can&apos;t see, like fit,
                      coaching and injuries.
                    </p>
                  </Panel>
                </div>

                <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
                  <Panel title="Season by season, out of sample" bodyClass="overflow-x-auto">
                    <table className="dt">
                      <thead>
                        <tr>
                          <Th tip="Season tested, with everything fitted only on the seasons before it.">
                            Season
                          </Th>
                          <Th num tip="Players with 500+ minutes and a season before">
                            Players
                          </Th>
                          <Th num tip="Mean absolute miss in Game Score per game">
                            Player miss
                          </Th>
                          <Th num tip="Repeating last season's Game Score">
                            Naive
                          </Th>
                          <Th num tip="80% range, set from every season before this one">
                            80% range
                          </Th>
                          <Th num tip="Share of this season's misses inside that range">
                            Inside
                          </Th>
                          <Th num tip="Mean absolute miss in wins, lines fitted before">
                            Team wins miss
                          </Th>
                          <Th
                            num
                            tip="Miss from guessing 41 wins for every team: the floor any model has to beat."
                          >
                            Guess 41
                          </Th>
                        </tr>
                      </thead>
                      <tbody>
                        {ROLLING.toReversed()
                          .slice(0, ROLLING_SHOWN)
                          .map((r) => {
                            const retro = RETRO_BY_SEASON.find((x) => x.season === r.season);
                            return (
                              <tr key={r.season}>
                                <td>{seasonLabel(r.season)}</td>
                                <td className="num text-muted-foreground">{r.n}</td>
                                <td
                                  className={`num ${r.mae < r.naiveMae ? "text-accent" : "text-low"}`}
                                >
                                  {r.mae.toFixed(2)}
                                </td>
                                <td className="num">{r.naiveMae.toFixed(2)}</td>
                                <td className="num whitespace-nowrap text-muted-foreground">
                                  {signed1(r.low)} to {signed1(r.high)}
                                </td>
                                <td
                                  className={`num ${Math.abs(r.coverage - 0.8) <= 0.05 ? "" : "text-low"}`}
                                >
                                  {Math.round(r.coverage * 100)}%
                                </td>
                                <td
                                  className={`num ${retro && retro.mae < retro.naiveMae ? "text-accent" : ""}`}
                                >
                                  {retro ? retro.mae.toFixed(1) : "–"}
                                </td>
                                <td className="num">{retro ? retro.naiveMae.toFixed(1) : "–"}</td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                    <p className="px-2.5 py-2 text-footer text-muted-foreground">
                      Each row is scored only with what was known before it: the range from earlier
                      seasons&apos; misses, the team lines fitted on earlier seasons. Player miss
                      here is the ridge projection, refitted each season on the seasons before it;
                      green where it beats repeating last season. Red range: missed 80% by more than
                      5 points. 2011-12, 2019-20 and 2020-21 were short seasons. Showing the last{" "}
                      {ROLLING_SHOWN} of {ROLLING.length}.
                    </p>
                  </Panel>

                  <Panel title="Adding up a roster: what fits best" bodyClass="overflow-x-auto">
                    <table className="dt">
                      <thead>
                        <tr>
                          <Th tip="How the roster was added up into one strength number.">
                            Strength measure
                          </Th>
                          <Th
                            num
                            tip="Share of the spread in net rating the measure explains (0 to 1)."
                          >
                            R²
                          </Th>
                          <Th num tip="Net rating scatter left over">
                            ±Net
                          </Th>
                        </tr>
                      </thead>
                      <tbody>
                        {STRENGTH_TRIALS.map((t) => (
                          <tr key={t.label} className={t.inUse ? "font-semibold" : ""}>
                            <td>{t.label}</td>
                            <td className="num">{t.r2.toFixed(3)}</td>
                            <td className="num">{t.residSd.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="px-2.5 py-2 text-footer text-muted-foreground">
                      Same {NET_POINTS.length} team-seasons for each, each measured against its own
                      season&apos;s league. The differences are small. The simulator keeps the top-8
                      sum: top 5 would make a trade for a sixth man count for nothing, and the
                      minutes cap adds little. Not measuring against the season&apos;s league costs
                      the most: Game Score levels drift with the era.
                    </p>
                  </Panel>
                </div>
              </>
            ),
          },
          {
            id: "retro",
            label: "Past season",
            content: (
              <Panel
                title={`${season} wins, forecast before the season`}
                bodyClass="overflow-x-auto"
              >
                <table className="dt">
                  <thead>
                    <tr>
                      <Th tip="Team and season replayed.">Team</Th>
                      <Th
                        num
                        tip="Rotation strength: top-8 projected Game Score against the league that season."
                      >
                        Strength
                      </Th>
                      <Th
                        num
                        tip="Wins forecast before the season, from lines fitted only on earlier seasons."
                      >
                        Forecast
                      </Th>
                      <Th num tip="Wins the team actually finished with.">
                        Actual
                      </Th>
                      <Th num tip="Forecast minus actual, in wins.">
                        Miss
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {RETRO.rows
                      .toSorted(
                        (a, b) => Math.abs(b.wins - b.predicted) - Math.abs(a.wins - a.predicted),
                      )
                      .map((r) => (
                        <tr key={r.code}>
                          <td>
                            <TeamMark code={r.code} />
                          </td>
                          <td className="num">{one(r.strength)}</td>
                          <td className="num">{r.predicted.toFixed(0)}</td>
                          <td className="num">{Math.round(r.wins)}</td>
                          <td
                            className={`num ${Math.abs(r.wins - r.predicted) > 10 ? "text-low" : ""}`}
                          >
                            {signed1(r.wins - r.predicted)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                <p className="px-2.5 py-2 text-footer text-muted-foreground">
                  Out of sample: both lines were fitted only on seasons before {season}. Biggest
                  misses first. Each player counts for the team he played the most minutes for that
                  season, so in-season trades are known here and not in a real preseason forecast.
                </p>
              </Panel>
            ),
          },
          {
            id: "method",
            label: "Method",
            content: (
              <Panel title="Method and limits" bodyClass="p-3">
                <ol className="flex max-w-3xl list-decimal flex-col gap-1 pl-5 text-footer text-muted-foreground">
                  <li>
                    Player projection: Game Score per game (Hollinger) from a ridge regression on 47
                    inputs: the 3-2-1 weighted history pulled toward league average, each of the
                    last three seasons, minutes, the shape of the box score, years in the league and
                    draft slot. It beat the 3-2-1 projection in {RIDGE_WON.length} of{" "}
                    {PROJECTION_BY_SEASON.length} seasons from{" "}
                    {seasonLabel(PROJECTION_BY_SEASON[0]!.season)} to {season}
                    {RIDGE_LOST.length > 0 &&
                      ` (not ${RIDGE_LOST.map(seasonLabel).join(" or ")}${RIDGE_LOST.every((x) => x < DRAFT_RECORDS_FROM + 5) ? ": fitted before the draft records in the data, from 2003, cover most veterans" : ""})`}{" "}
                    and tied an XGBoost blend (model bake-off). Players who missed last season keep
                    the 3-2-1 projection with one year of aging.
                  </li>
                  <li>
                    Team strength: the top 8 projected players on today&apos;s books, summed. Top 5,
                    top 10 and a 240-minute cap were tried on the same team-seasons and fit no
                    better (table above).
                  </li>
                  <li>
                    One simulated season: every rotation player&apos;s level = projection + a miss
                    drawn at random from {RANGE.n.toLocaleString()} real misses (
                    {seasonLabel(RANGE.seasons[0]!)} to {season}); strength → net rating by the
                    fitted line, plus normal noise for the scatter the player misses don&apos;t
                    explain; net rating → expected wins (wins = {WIN_FIT.a.toFixed(1)} +{" "}
                    {WIN_FIT.b.toFixed(2)} × net); 82 games played as coin flips at that rate.
                  </li>
                  <li>
                    Standings: by wins within each conference, ties broken at random (the in-season
                    forecast uses the real tiebreakers). Seeds 1–6 playoffs, 7–10 play-in.
                  </li>
                  <li>
                    Not modeled: injuries beyond what the misses already contain, minutes changes,
                    schedule strength, in-season trades. Treat ranges as the floor of the real
                    uncertainty.
                  </li>
                  <li>
                    Seeded: the same seed and run count reproduce a result exactly. Engine tests:
                    packages/player-model/src/sim.test.ts.
                  </li>
                </ol>
              </Panel>
            ),
          },
        ]}
      />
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
      {NET_POINTS.toSorted((a, b) => a.season - b.season).map((p) => {
        const last = p.season === LAST_SEASON;
        return (
          <circle
            key={`${p.season}-${p.code}`}
            cx={sx(p.strength)}
            cy={sy(p.net)}
            r={last ? 2.6 : 1.6}
            className={last ? "fill-series-1 stroke-panel" : "fill-muted-foreground/35"}
            strokeWidth={last ? 0.8 : 0}
          >
            <title>{`${p.code} ${seasonLabel(p.season)}: strength ${p.strength.toFixed(1)}, net ${p.net.toFixed(1)}, ${Math.round(p.wins)} wins`}</title>
          </circle>
        );
      })}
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

/** The in-season forecast's parameters and its replay on finished seasons. */
function InSeason() {
  const { perTeam, near } = nearest();
  const params = [
    {
      label: "Home edge",
      value: `${one(MODEL.edge)} pts`,
      note: "How much home teams won by on average over the last three seasons",
    },
    {
      label: "One game's spread",
      value: `±${one(MODEL.gameSd)} pts`,
      note: `How far a margin lands from the two ratings plus the edge. Who wins is surer, ±${one(MODEL.winSd ?? MODEL.gameSd)}: blowouts widen margins, not who wins`,
    },
    {
      label: "What the roster says",
      value: `R² ${PRIOR_R2.toFixed(2)}`,
      note: `Final rating from top-8 Game Score (${PRIOR_COEF[1]!.toFixed(2)} per point) and last season's (${PRIOR_COEF[2]!.toFixed(2)}); misses by ±${one(PRIOR_SD)}, ±${one(PRIOR_STRENGTH_SD)} less the luck in a final rating`,
    },
    {
      label: "Drift",
      value: `±${one(DRIFT)} pts`,
      note: "How much a team's real level moves from one half of the season to the other",
    },
    {
      label: "What a better player adds",
      value: `${PER_GS.toFixed(2)} pts`,
      note: "Points a game for each extra point of Game Score in the best eight",
    },
    {
      label: "Player miss",
      value: `±${one(spreadAfter(20, PLAYER_SD))} GS`,
      note: `How far off one player's estimate tends to be after 20 games: the ± on a trade. Before he plays it's ±${one(PLAYER_SD)}`,
    },
  ];
  return (
    <section id="forecast" className="flex scroll-mt-14 flex-col gap-3">
      <h2 className="text-lead font-semibold text-ink">In season: the forecast on every page</h2>
      <p className="max-w-3xl text-link text-body">
        Games already played count as they happened. For each team, we mix how good the roster looks
        with how it has played, and lean more on results as the season goes. Then we play the{" "}
        {SEASON.upcoming} games left 10,000 times, plus the play-in and four best-of-seven rounds.
        To see if it works, we ran the same thing on {REPLAY_SEASONS.length} finished seasons (
        {seasonLabel(REPLAY_SEASONS[0]!)} to {seasonLabel(REPLAY_SEASONS.at(-1)!)}, minus the three
        short ones), using only what was known at the time, and compared it with how each season
        ended.
      </p>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Replayed on past seasons" bodyClass="overflow-x-auto">
          <table className="dt">
            <thead>
              <tr>
                <Th num tip="Average games played per team when the forecast was made.">
                  Games in
                </Th>
                <Th num term="miss">
                  Forecast miss
                </Th>
                <Th num tip="Miss of the preseason roster projection alone, ignoring results.">
                  Roster only
                </Th>
                <Th num tip="Miss of today's win rate × 82: the back-of-envelope forecast.">
                  Record pace
                </Th>
                <Th num term="range80">
                  80% range held
                </Th>
                <Th
                  num
                  tip="Average width of the 80% range, in wins: narrower is sharper, but only if it still holds."
                >
                  Range width
                </Th>
              </tr>
            </thead>
            <tbody>
              {SEASON_BACKTEST.map((r) => (
                <tr key={r.at} className={r === near ? "bg-accent-soft font-semibold" : undefined}>
                  <td className="num">{r.at}</td>
                  <td className="num">{one(r.model)}</td>
                  <td className="num">{one(r.preseason)}</td>
                  <td className="num">{r.pace === undefined ? "–" : one(r.pace)}</td>
                  <td className="num">{Math.round(r.coverage * 100)}%</td>
                  <td className="num">{one(r.width)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t px-2.5 py-1.5 text-footer text-muted-foreground">
            Average miss in final wins, {near.teams} team-seasons per row. The highlighted row is
            closest to where we are now ({perTeam} games in). &ldquo;Record pace&rdquo; is just the
            win rate so far times 82. The range should hold about 80% of the time.
          </p>
        </Panel>
        <Panel title="What it's built from" bodyClass="grid gap-px bg-border sm:grid-cols-2">
          {params.map((p) => (
            <div key={p.label} className="flex flex-col gap-0.5 bg-panel p-2.5">
              <span className="label">{p.label}</span>
              <span className="text-link font-semibold tabular-nums text-ink">{p.value}</span>
              <span className="text-footer text-muted-foreground">{p.note}</span>
            </div>
          ))}
        </Panel>
      </div>
      <PlayoffTrack />
      <Calibration />
      <ModelGaps />
    </section>
  );
}

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** Injuries, tiebreakers, rookies and playoff rotations: what each does, or why it isn't in. */
function ModelGaps() {
  const out = ABSENCES.toSorted((a, b) => a.delta - b.delta);
  const rookies = TEAMS.flatMap((t) => booksOf(t.code)).filter((c) => !c.dead && c.rookie);
  const top = rookies.toSorted((a, b) => b.rookie!.gs - a.rookie!.gs).slice(0, 3);
  const r = ROTATION_CHECK;
  const check = ABSENCE_CHECK;
  const mid = check.byCut.find((c) => c.at === 41)!;
  const restRows = REST_CHECK.rows.filter((x) => x.at === 41);
  const restBetter = restRows.filter((x) => x.logLoss[1]! < x.logLoss[0]!).length;
  const sharper = 1 - mid.brier[1]! / mid.brier[0]!;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-heading font-semibold text-ink">
        Knowing who&apos;s out makes game calls {pctOf(sharper)} sharper by midseason; tiebreakers
        and rookies are in too
      </h3>
      <p className="max-w-3xl text-link text-body">
        A point of top-8 Game Score sitting out costs {ABSENCE_COST.perGs.toFixed(2)} ±{" "}
        {ABSENCE_COST.se.toFixed(2)} points a game, fitted on {ABSENCE_COST.n.toLocaleString()}{" "}
        games of who sat. Each replayed season used only the cost fitted before it. Playing the
        night before costs {one(REST_COST.perGs)} ± {one(REST_COST.se)} points. Counting it made
        single-game calls better in {restBetter} of {restRows.length} replayed seasons from
        midseason on, but didn&apos;t change how close the final win totals came, so it&apos;s used
        only for single games.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={`Who's out now: ${out.length} players`} bodyClass="overflow-x-auto">
          <table className="dt">
            <thead>
              <tr>
                <Th tip="Listed Out or suspended on the latest ESPN injury report.">Player</Th>
                <Th
                  num
                  tip="Points a game his team loses while he's out, on top of teammates out longer: its top 8 with all of them gone, at the fitted cost."
                >
                  Cost
                </Th>
                <Th num tip="Expected return, from the injury report.">
                  Back
                </Th>
              </tr>
            </thead>
            <tbody>
              {out.slice(0, 5).map((a) => (
                <tr key={`${a.code}:${a.name}`}>
                  <td className="whitespace-nowrap">
                    <TeamMark code={a.code} /> <span className="ml-1">{a.name}</span>
                  </td>
                  <td className="num">−{one(-a.delta)}</td>
                  <td className="num whitespace-nowrap">{shortDate(a.until)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t px-2.5 py-1.5 text-footer text-muted-foreground">
            Each player listed Out comes off his team&apos;s games before his return date. Teammates
            out together cost what they cost together: the next men in get thinner. Day-to-day
            players are left in.
          </p>
        </Panel>
        <Panel title="Game calls, with and without who sat" bodyClass="overflow-x-auto">
          <table className="dt">
            <thead>
              <tr>
                <Th num tip="Average games played per team when the calls were made.">
                  Games in
                </Th>
                <Th num tip="Ratings as played, no one out.">
                  Before
                </Th>
                <Th
                  num
                  tip="Who sat each game taken off his team, at the fitted cost: what a game-day injury report gives."
                >
                  Who sat
                </Th>
                <Th num tip="Also rating every team as if its stars had played every game so far.">
                  Full strength
                </Th>
              </tr>
            </thead>
            <tbody>
              {check.byCut
                .filter((c) => SHOWN_AT.includes(c.at))
                .map((c) => (
                  <tr key={c.at}>
                    <td className="num">{c.at}</td>
                    {c.brier.map((b, i) => (
                      <td key={i} className="num">
                        {b.toFixed(3)}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
          <p className="border-t px-2.5 py-1.5 text-footer text-muted-foreground">
            Every game left after each point in {check.seasons} replayed seasons, called from the
            strengths then. Brier score: the average squared gap between the call and the result,
            lower is better. Rating teams at full strength adds nothing, so the forecast keeps
            ratings as played: teams that lose players keep losing them (first-half injury load
            against second-half, r = {check.persistence.r.toFixed(2)} over{" "}
            {check.persistence.teamSeasons} team-seasons).
          </p>
        </Panel>
        <Panel
          title="And the rest"
          className="lg:col-span-2"
          bodyClass="flex flex-col gap-2 p-2.5 text-link text-body"
        >
          <p>
            <span className="font-semibold text-ink">Tiebreakers.</span> Teams level on wins are
            seeded by the NBA&apos;s steps: head-to-head, division leader, division record,
            conference record, then a coin flip. Banked games count toward head-to-head.
          </p>
          <p>
            <span className="font-semibold text-ink">Rookies.</span> {rookies.length} players with
            no NBA seasons count for what players taken at their draft slot averaged as rookies (
            {top.map((c, i) => (
              <span key={c.key}>
                {i > 0 ? ", " : ""}
                {c.name} No. {c.rookie!.pick}: {one(c.rookie!.gs)}
              </span>
            ))}{" "}
            Game Score). Few reach a top 8, so the replays barely move.
          </p>
          <p>
            <span className="font-semibold text-ink">Playoff rotations: tested, not yet in.</span>{" "}
            Stars play more minutes in the playoffs, so top-heavy teams might beat their odds. On{" "}
            {r.n} playoff teams in {r.seasons} replayed seasons, the most top-heavy third won{" "}
            {Math.abs(r.heavy).toFixed(2)} rounds {r.heavy >= 0 ? "more" : "fewer"} than their odds
            said; the least top-heavy third, {Math.abs(r.flat).toFixed(2)}{" "}
            {r.flat >= 0 ? "more" : "fewer"} ({r.per10 >= 0 ? "+" : "−"}
            {Math.abs(r.per10).toFixed(2)} ± {r.se10.toFixed(2)} rounds per 10 points of top-3
            share). {rotationVerdict(Math.abs(r.per10) / r.se10)}
          </p>
        </Panel>
      </div>
    </div>
  );
}

/** How far the playoff-rotation slope sits from zero, in standard errors, in words. */
const rotationVerdict = (z: number) =>
  z >= 2
    ? "That is two or more standard errors from zero, so a playoff term is worth fitting; until it is tested on seasons it didn't see, the forecast has none."
    : z >= 1.5
      ? "That is just under two standard errors from zero: a playoff term is worth fitting, but until it is tested on seasons it didn't see, the forecast has none."
      : "That sits inside the noise, so the forecast has no playoff term.";
const pctOf = (x: number) => `${Math.round(100 * x)}%`;
/** Rows shown in the season-by-season tables: the latest ones, with the averages over all. */
const ROLLING_SHOWN = 10;
const CHAMPIONS_SHOWN = 10;
const RIDGE_WON = PROJECTION_BY_SEASON.filter((r) => r.ridge < r.v0);
/** First draft in the data: before about five years on, most veterans' draft slot is unknown. */
const DRAFT_RECORDS_FROM = 2003;
const RIDGE_LOST = PROJECTION_BY_SEASON.filter((r) => r.ridge >= r.v0).map((r) => r.season);
const SHOWN_AT = [0, 20, 41, 60];

/** The title odds, replayed: how much better than equal odds, and where each champion stood. */
function PlayoffTrack() {
  const at41 = POSTSEASON_BACKTEST.find((r) => r.at === 41)!;
  const title41 = at41.stages.find((s) => s.stage === "title")!;
  const title0 = POSTSEASON_BACKTEST.find((r) => r.at === 0)!.stages.find(
    (s) => s.stage === "title",
  )!;
  const shown = CHAMPIONS.toReversed().slice(0, CHAMPIONS_SHOWN);
  const topThree = CHAMPIONS.filter((c) => c.byPoint.find((p) => p.at === 41)!.rank <= 3).length;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-heading font-semibold text-ink">
        Title odds: {pctOf(title41.skill)} better than equal odds by midseason,{" "}
        {pctOf(title0.skill)} on opening night
      </h3>
      <p className="max-w-3xl text-link text-body">
        The same replays play the postseason too, and are scored on how far each team got (
        {CHAMPIONS.length} seasons, playoffs from {PLAYOFFS_SOURCE.name}). The score is the Brier
        score: the average squared gap between the odds and what happened. Below, it&apos;s shown as
        how much smaller that gap is than giving every team the same odds. At midseason, {topThree}{" "}
        of {CHAMPIONS.length} champions were in the top three for the title. On opening night the
        odds already beat equal odds, but by much less: a roster alone picks a champion only
        loosely.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Better than equal odds, by stage" bodyClass="overflow-x-auto">
          <table className="dt">
            <thead>
              <tr>
                <Th num tip="Average games played per team when the odds were made.">
                  Games in
                </Th>
                {at41.stages.map((s) => (
                  <Th
                    key={s.stage}
                    num
                    tip={`${s.label}: Brier score ${s.brier.toFixed(3)} at midseason, against ${s.base.toFixed(3)} for equal odds.`}
                  >
                    {s.stage === "confFinals"
                      ? "Conf. finals"
                      : s.stage === "round2"
                        ? "Round 2"
                        : s.label.replace(/^(Make|Reach|Win) the /, "")}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {POSTSEASON_BACKTEST.map((r) => (
                <tr key={r.at}>
                  <td className="num">{r.at || "Opening night"}</td>
                  {r.stages.map((s) => (
                    <td key={s.stage} className="num">
                      {pctOf(s.skill)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t px-2.5 py-1.5 text-footer text-muted-foreground">
            0% would be no better than equal odds; 100% would be certain and right. Before 2015-16,
            division winners were seeded in the top four (top three before 2006-07); the replay
            seeds by record, so a few first-round pairings differ.
          </p>
        </Panel>
        <Panel title="Each champion's title odds, and rank" bodyClass="overflow-x-auto">
          <table className="dt">
            <thead>
              <tr>
                <Th tip="The season, and the team that won the title.">Champion</Th>
                {SHOWN_AT.map((at) => (
                  <Th
                    key={at}
                    num
                    tip={`Its title odds and rank among the 30 teams ${at ? `${at} games in` : "on opening night"}.`}
                  >
                    {at ? `${at} games` : "Opening"}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.season}>
                  <td className="whitespace-nowrap">
                    <span className="mr-1.5 text-muted-foreground tabular-nums">
                      {seasonLabel(c.season)}
                    </span>
                    <TeamMark code={c.code} />
                  </td>
                  {SHOWN_AT.map((at) => {
                    const p = c.byPoint.find((x) => x.at === at)!;
                    return (
                      <td key={at} className="num whitespace-nowrap">
                        {pctOf(p.title)} <span className="text-muted-foreground">#{p.rank}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t px-2.5 py-1.5 text-footer text-muted-foreground">
            The {shown.length} latest of {CHAMPIONS.length} champions; the scores cover all of them.
          </p>
        </Panel>
      </div>
    </div>
  );
}

/**
 * Do the postseason odds mean what they say? The replayed odds of reaching each round, grouped
 * by the odds given, against how often teams got there, at three points in the season.
 */
function Calibration() {
  const mid = RELIABILITY.find((r) => r.at === 41)!;
  const third = mid.bins.find((b) => b.lo === 0.25)!;
  const favs = mid.bins.filter((b) => b.predicted >= 0.6);
  const favN = favs.reduce((a, b) => a + b.n, 0);
  const lean = favs.reduce((a, b) => a + (b.observed - b.predicted) * b.n, 0) / Math.max(1, favN);
  const shown = RELIABILITY.filter((r) => [20, 41, 60].includes(r.at));
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-heading font-semibold text-ink">
        Calibration: when the odds said {Math.round(100 * third.lo)}–{pctOf(third.hi)}, teams got
        there {pctOf(third.observed)} of the time
      </h3>
      <p className="max-w-3xl text-link text-body">
        A good forecast is right about how often it&apos;s right: about 30% of its 30% calls should
        come true. Each dot is a band of odds from the replays ({mid.teamSeasons} team-seasons, each
        scored on all five rounds). At midseason, {mid.inside} of {mid.bins.length} bands land
        inside the range chance allows for that many calls; a well-sized range misses about 1 in 10.{" "}
        {lean < -0.03
          ? `The odds run a little hot on favorites: from 60% up, teams got there ${Math.round(-100 * lean)} points less often than the odds said.`
          : lean > 0.03
            ? `The odds run a little cold on favorites: from 60% up, teams got there ${Math.round(100 * lean)} points more often than the odds said.`
            : "No lean on favorites either way."}{" "}
        One team counts once per round, so its five calls are related and the ranges are a little
        too narrow.
      </p>
      <Panel bodyClass="p-3">
        <ViewTabs
          label="Point in the season"
          initial="41"
          views={shown.map((r) => ({
            id: String(r.at),
            label: `${r.at} games in`,
            content: (
              <div className="grid gap-3 sm:grid-cols-[20rem_1fr] sm:items-start">
                <ReliabilityChart bins={r.bins} label={`${r.at} games in`} />
                <p className="text-footer text-muted-foreground">
                  {r.n.toLocaleString("en-US")} calls. {r.inside} of {r.bins.length} bands inside
                  their 90% range. Dot: how often teams given those odds reached the round. Bar: the
                  range chance allows. Dashed line: perfect calibration.
                </p>
              </div>
            ),
          }))}
        />
      </Panel>
    </div>
  );
}
