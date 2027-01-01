import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CalibrationChart } from "@/components/model/calibration-chart";
import { ModelTabs } from "@/components/model/tabs";
import { Part, Top } from "@/components/page";
import {
  calibration,
  coaching,
  passedUp,
  plan,
  ranges,
  recheck,
  reading,
  scores,
  TARGETS,
  verdicts,
  worstGap,
  type Verdict,
} from "@/lib/model";
import { preview } from "@/lib/preview";
import { readings, seasonTest } from "@/lib/season";

export const metadata: Metadata = preview(
  "Model accuracy",
  "How close Fourth Down's chances of winning are to what happened, where it's weak, and what was tested and dropped.",
);

const test2026 = seasonTest();

const NOTES = "https://github.com/danwatson828/danwatsonlabs/blob/main/docs/evals/";
const LINK = "text-ink underline decoration-slot-border underline-offset-4 hover:decoration-accent";

const n = (x: number) => x.toLocaleString("en-US");
const pct = (share: number) => `${Math.round(100 * share)}%`;
const one = (x: number) => x.toFixed(1);
const size = (x: number, digits: number) => Math.abs(x).toFixed(digits);
const signed = (x: number, digits = 2) =>
  `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(digits)}`;

const Note = ({ file, children }: { file: string; children: ReactNode }) => (
  <a href={`${NOTES}${file}`} className={LINK}>
    {children}
  </a>
);

const TONE: Record<Verdict, string> = {
  Met: "bg-slot text-ink",
  Missed: "bg-low-soft text-low",
  "Not measured": "border border-slot-border text-muted-foreground",
};

function Target(p: { aim: string; verdict: Verdict; children: ReactNode }) {
  return (
    <li className="border-t py-4">
      <div className="flex items-start justify-between gap-4">
        <h3 className="font-semibold text-ink">{p.aim}</h3>
        <span className={`shrink-0 px-2.5 py-0.5 font-semibold ${TONE[p.verdict]}`}>
          {p.verdict}
        </span>
      </div>
      <p className="mt-1">{p.children}</p>
    </li>
  );
}

const HEAD = "py-2 pl-3 text-right font-semibold first:pl-0 first:text-left";
const CELL = "py-2 pl-3 text-right text-ink";
const NAME = "py-2 text-left font-normal";

function Weak({ claim, children }: { claim: string; children: ReactNode }) {
  return (
    <li>
      <strong className="font-semibold text-ink">{claim}</strong> {children}
    </li>
  );
}

const PARTS = [
  ["All situations", "all"],
  ["First three quarters", "earlier"],
  ["Fourth quarter, except below", "fourth_quarter"],
  ["Last five minutes, within 8 points", "late_and_close"],
  ["Fourth downs", "fourth_down"],
  ["After a touchdown", "touchdown"],
] as const;

export default function Page() {
  const groups = calibration();
  const plays = groups.reduce((sum, g) => sum + g.plays, 0);
  const {
    test_2024_25: test,
    head_start_2022_23: start,
    agreement_2022_23: agree,
    outcomes,
  } = scores;
  const { before, after } = ranges;
  const missed = Object.values(verdicts).filter((v) => v === "Missed").length;
  const made = Math.round(
    (outcomes.field_goal_60.kicks * outcomes.field_goal_60.actual.value) / 100,
  );
  const expected = Math.round(
    (outcomes.field_goal_60.kicks * outcomes.field_goal_60.predicted) / 100,
  );
  const short = -outcomes.go.predicted_minus_actual;

  return (
    <>
      <Top
        nav={<ModelTabs on="/model" />}
        title="Model accuracy"
        cells={[
          { value: one(worstGap(groups)), name: "points off, at worst", tone: "good" },
          { value: `${4 - missed} of 4`, name: "targets met" },
        ]}
      />
      <p className="mt-5 max-w-3xl text-lg text-pretty">
        Its chances of winning are close to what happened. Sorted into ten groups, from long shots
        to near locks, teams won within {one(worstGap(groups))} points of what it said in every one.
        It&apos;s weakest late in close games, and it{" "}
        {missed === 0 ? "met" : `missed ${["none", "one", "two", "three", "all"][missed]} of`} the
        four targets we could score.
      </p>

      <Part id="calibration" title="Predicted chances against results">
        <p>
          Chances and results are close. This covers {n(plays)} plays from 1999 to 2025, before
          overtime. Each chance comes from a version of the model that never saw that game. It did
          learn from other games that season, which is easier than calling a season that hasn&apos;t
          been played.
        </p>
        <CalibrationChart groups={groups} />
        <details>
          <summary className="min-h-11 py-2 font-semibold text-ink">See the numbers</summary>
          <table className="w-full tabular-nums">
            <thead>
              <tr>
                <th scope="col" className={HEAD}>
                  Model said
                </th>
                <th scope="col" className={HEAD}>
                  Teams won
                </th>
                <th scope="col" className={HEAD}>
                  Plays
                </th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.said} className="border-t">
                  <th scope="row" className={NAME}>
                    {one(g.said)}%
                  </th>
                  <td className={CELL}>{one(g.won)}%</td>
                  <td className={CELL}>{n(g.plays)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <p>
          This grades the chance of winning, not the advice. On {n(outcomes.choices.fourth_downs)}{" "}
          fourth downs from 2022 and 2023, the model gave the choices coaches made a{" "}
          {one(outcomes.choices.said)}% chance on average, and those teams won{" "}
          {one(outcomes.choices.won)}%. Nobody can see how the other choice would have gone.
        </p>
        <p>
          More: <Note file="nfl-past-games-v0.md">past games</Note>,{" "}
          <Note file="nfl-whole-engine-v0.md">the whole engine</Note>
        </p>
      </Part>

      <Part id="targets" title="The targets we set before building it">
        <ul className="border-b">
          <Target aim="As accurate as nflfastR's best model" verdict={verdicts.accuracy}>
            On 2024 and 2025 its error was {test.models.ours.log_loss.toFixed(4)}, against{" "}
            {test.models.vegas_wp.log_loss.toFixed(4)}. Lower is better.{" "}
            {verdicts.accuracy === "Missed"
              ? "The gap is small, but bigger than chance alone explains."
              : "Any gap is within what chance explains."}
          </Target>
          <Target
            aim={`Chances off by less than ${TARGETS.calibration} points on average`}
            verdict={verdicts.calibration}
          >
            Off by {one(test.calibration.value)} on 2024 and 2025. With this many games, a perfect
            model would show about {one(test.calibration_by_chance)} by luck, so this finds no
            problem but doesn&apos;t prove there is none.
          </Target>
          <Target
            aim={`90% ranges that hold the truth at least ${pct(TARGETS.ranges)} of the time`}
            verdict={verdicts.ranges}
          >
            In our second test, on new simulated seasons, ranges for the gap between options held it{" "}
            {one(100 * recheck.results.all.gaps_held.held)}% of the time and ranges for a chance of
            winning {one(100 * recheck.results.all.wins_held.held)}%. Both have to reach{" "}
            {pct(TARGETS.ranges)}. The first test had both at 90%.
          </Target>
          <Target
            aim={`Same pick as nfl4th on at least ${TARGETS.agreement}% of clear calls`}
            verdict={verdicts.agreement}
          >
            They matched on {one(agree.clear.same.value)}% of {n(agree.clear.calls)} clear calls.
          </Target>
          <Target aim="Three testers can read the answer from a phone alone" verdict="Not measured">
            We haven&apos;t run this test.
          </Target>
          <Target aim="A new answer in under half a second on a phone" verdict="Not measured">
            On a slowed-down Mac it was fast enough, except for the ranges in some close games in
            the last minute. It hasn&apos;t been timed on a real phone.
          </Target>
        </ul>
        <p>
          The chance of winning was scored on 2024 and 2025 twice: once for the first model and once
          for an improved one that was chosen on earlier seasons. The fourth-down models were scored
          on them once, and the chart above includes them too. We didn&apos;t tune the model on any
          of those scores, but two seasons looked at this often aren&apos;t a fresh test. Two
          late-game changes came later and weren&apos;t scored on them. The model in the app was
          then refitted, with the same settings, on every season from 1999 to 2025.
        </p>
      </Part>

      <Part id="nflfastr" title="Against nflfastR">
        <p>
          nflfastR is the public standard for NFL win probability. We scored both on the same{" "}
          {n(test.first_downs)} first downs from {n(test.games)} games in 2024 and 2025.
        </p>
        <table className="w-full tabular-nums">
          <thead>
            <tr>
              <th scope="col" className={HEAD}>
                Model
              </th>
              <th scope="col" className={HEAD}>
                Error (log loss)
              </th>
              <th scope="col" className={HEAD}>
                Points off
              </th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["Fourth Down", test.models.ours],
                ["nflfastR, with the point spread", test.models.vegas_wp],
                ["nflfastR, without it", test.models.wp],
              ] as const
            ).map(([name, m]) => (
              <tr key={name} className="border-t">
                <th scope="row" className={NAME}>
                  {name}
                </th>
                <td className={CELL}>{m.log_loss.toFixed(4)}</td>
                <td className={CELL}>{one(m.calibration)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          <strong className="font-semibold text-ink">The match probably wasn&apos;t even.</strong>{" "}
          nflfastR&apos;s training code uses every finished season, so its model has very likely
          seen these games. Ours hadn&apos;t. On {n(start.games)} games from 2022 and 2023, seeing
          the games first was worth {size(start.seeing_the_answers.value, 4)} to a close copy of its
          model. The gap here is {size(test.behind_vegas_wp.value, 4)}.
        </p>
        <p>
          On those earlier games, with both trained on the same seasons, our first model and the
          copy{" "}
          {start.even_terms.low <= 0 && start.even_terms.high >= 0
            ? "couldn't be told apart"
            : "did differ"}
          . We haven&apos;t run that even match on 2024 and 2025.
        </p>
        <p>
          More: <Note file="nfl-win-probability-v0.md">chance of winning</Note>
        </p>
      </Part>

      <Part id="nfl4th" title="Against nfl4th">
        <p>
          nfl4th is the best-known open fourth-down model. On {n(agree.all.calls)} fourth downs from
          2022 and 2023, both picked the same option {one(agree.all.same.value)}% of the time: on{" "}
          {one(agree.clear.same.value)}% of the calls we label clear and{" "}
          {one(agree.close.same.value)}% of the ones we label close.
        </p>
        <p>
          That&apos;s a second opinion, not proof. Both models learned from much the same plays,
          including these two seasons, so they can share mistakes. Only {agree.late_clear} of the
          clear calls came late in a close game. We compared fourth downs only, not extra points
          against going for two.
        </p>
        <h3 className="pt-2 font-semibold text-ink">Where they part ways on clear calls</h3>
        <p>
          The most any of these costs is {one(agree.clear.highest_cost)} points of win probability,
          if nfl4th is right.
        </p>
        <ul>
          {agree.apart.map((a) => (
            <li key={a.spot} className="border-t py-2">
              <span className="text-ink">{a.spot}</span>
              <span className="block text-sm text-muted-foreground">
                {a.plays} {a.plays === 1 ? "play" : "plays"}. We say {a.ours.toLowerCase()}, nfl4th
                says {a.nfl4th.toLowerCase()}.
              </span>
            </li>
          ))}
        </ul>
        <p>
          One steady difference: with 11 or more yards to go, we rate going for it about{" "}
          {one(agree.long_gap)} points higher. Our conversion rates there match real attempts within
          the margin of error, so the difference may come from what happens after the play. We
          haven&apos;t settled it.
        </p>
        <p>
          More: <Note file="nfl-agreement-v0.md">nfl4th comparison</Note>
        </p>
      </Part>

      <Part id="ranges" title="Range coverage">
        <p>
          In real games nobody knows the true chance of winning. So we built simulated seasons where
          we do, and counted how often our 90% ranges held the truth. Our first ranges held it only{" "}
          {pct(before.all.gaps_held.held)} of the time, so we made them wider and tested again. Then
          the late-game rules changed, so we ran a second test on situations and simulated seasons
          that nothing had been set on.
        </p>
        <table className="w-full tabular-nums">
          <caption className="pb-2 text-left text-sm text-muted-foreground">
            How often the range for the gap between options held the truth. The target is{" "}
            {pct(TARGETS.ranges)}.
          </caption>
          <thead>
            <tr>
              <th scope="col" className={HEAD}>
                Situations
              </th>
              <th scope="col" className={HEAD}>
                At first
              </th>
              <th scope="col" className={HEAD}>
                Wider
              </th>
              <th scope="col" className={HEAD}>
                Second test
              </th>
            </tr>
          </thead>
          <tbody>
            {PARTS.map(([name, key]) => {
              const held = recheck.results[key].gaps_held.held;
              return (
                <tr key={key} className="border-t">
                  <th scope="row" className={NAME}>
                    {name}
                  </th>
                  <td className={CELL}>{pct(before[key].gaps_held.held)}</td>
                  <td className={CELL}>{pct(after[key].gaps_held.held)}</td>
                  <td className={CELL}>
                    {one(100 * held)}%
                    {held < TARGETS.ranges && (
                      <span className="block text-sm text-low">under target</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>
          The second test has {recheck.results.all.situations} situations, so a row can be a few
          points off by luck. Of its {n(recheck.results.all.clear_calls)} clear calls,{" "}
          {one(100 * recheck.results.all.right_when_clear)}% were truly the best option, and the
          worst cost {one(recheck.results.all.worst_cost_when_clear)} points. It tests the method on
          made-up seasons, not on the NFL. If the real model makes bigger mistakes than the
          simulated one, the ranges are still too narrow.
        </p>
        <p>
          <strong className="font-semibold text-ink">One mistake it can&apos;t show</strong> is a
          wrong conversion rate, because the simulated teams convert the way our model expects. If
          real teams convert {one(100 * recheck.conversion_miss)} points more often, as they did in
          2024 and 2025, the ranges on fourth downs hold{" "}
          {pct(recheck.stress.convert_more.all.gaps_held.held)} of the time.
        </p>
        <p>
          About {outcomes.clear_share}% of real fourth downs come out clear. Among the clear calls
          to go for it, {outcomes.go_calls_that_flip.at_10_points_less}% would change if teams
          converted 10 points less often than the model thinks.
        </p>
        <p>
          More: <Note file="nfl-range-recheck-v1.md">second test</Note>,{" "}
          <Note file="nfl-range-coverage-v0.md">first test</Note>
        </p>
      </Part>

      <Part id="weak" title="Known weak spots">
        <ul className="space-y-4">
          <Weak claim="Close games in the last five minutes.">
            This is where its mistakes are biggest. The range for the gap between two options is
            about {Math.round(after.late_and_close.gap_points_long)} points long there, against{" "}
            {Math.round(after.earlier.gap_points_long)} in the first three quarters.
          </Weak>
          <Weak claim="It may like going for it too much.">
            Before 2024, teams that kicked when the model preferred going won {one(passedUp.more)}{" "}
            points more often than it expected ({one(passedUp.low)} to {one(passedUp.high)},{" "}
            {n(passedUp.plays)} plays). Coaches may have known something it doesn&apos;t. Don&apos;t
            read a small edge for going as advice.
          </Weak>
          <Weak claim="Coach scores lean on what going for it is worth.">
            A high score mostly means going for it more than usual. Take that out and scores barely
            repeat from one season to the next ({coaching.repeats.rest.correlation.toFixed(2)},
            against {coaching.repeats.over.correlation.toFixed(2)}). The order holds if going is
            worth 1.1 points less than the model says, but not at 2 points.{" "}
            <Note file="nfl-coach-checks-v1.md">The checks</Note>
          </Weak>
          <Weak claim="Coaches pick their spots.">
            Where the league goes less than 20% of the time, teams that went converted{" "}
            {one(coaching.unusual.change)} points more often, against the model, than teams did
            elsewhere ({one(coaching.unusual.low)} to {one(coaching.unusual.high)}). A team that
            would normally kick shouldn&apos;t expect their results.
          </Weak>
          <Weak claim="Recent fourth-down conversions.">
            In 2024 and 2025 teams converted {one(short)} points more often than it predicted. That
            pulls the other way, by about {one(outcomes.go.worth)} points of win probability.
          </Weak>
          <Weak claim="Field goals from 60 yards or longer.">
            Teams made {made} of {outcomes.field_goal_60.kicks} in 2024 and 2025. The model expected
            about {expected}.
          </Weak>
          <Weak claim="Overtime.">
            Its chances at the start of overtime were off by{" "}
            {Math.round(test.overtime.calibration.value)} points on {test.overtime.games} games,
            where luck alone gives about {Math.round(test.overtime.by_chance)}. That&apos;s too few
            games to say much. Its ranges missed too often in simulated overtimes, so the tool warns
            you there and gives no clear or close label.
          </Weak>
          <Weak claim="What it can't see.">
            Injuries, weather, the kicker, the play called and how far past the line &ldquo;4th and
            1&rdquo; is.
          </Weak>
          <Weak claim="What nobody has checked.">
            The ranges for kickoffs, runs and passes, and our{" "}
            <Link href="/coaches" className={LINK}>
              coach grades
            </Link>{" "}
            against anyone else&apos;s.
          </Weak>
        </ul>
      </Part>

      <Part id="dropped" title="What we tested and dropped">
        <p>
          The rule, set in advance: keep a change only if it clearly lowers the error on seasons it
          hadn&apos;t seen, without making the chances less accurate.
        </p>
        <ul>
          {scores.tried.map((t) => {
            const result = reading(t.change);
            return (
              <li key={`${t.tried} ${t.scored_on}`} className="border-t py-3">
                <div className="flex items-baseline justify-between gap-4">
                  <Note file={t.note}>{t.tried}</Note>
                  <span className="shrink-0 font-semibold text-ink">
                    {result === "Better" ? "Mixed" : result}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {t.scored_on}. Error {signed(t.change.value)} ({signed(t.change.low)} to{" "}
                  {signed(t.change.high)})
                </p>
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-muted-foreground">
          Error is log loss times 1,000, against the model it was meant to improve. Below zero is
          better. Wind lowered the error, but the chances matched real makes a little less closely.
          A second try, with wind read from the weather notes for 99% of outdoor kicks, came out the
          same way, so it stays out. It does matter: a 50-yard kick goes from about 79% in calm air
          to 66% in a 20 mph wind. One change passed the rule and was still left out: averaging a
          second kind of model into the conversion rates. The gain was tiny, and it would have made
          the download several times larger.
        </p>
      </Part>

      <Part id="sealed" title={test2026 ? "The one-time 2026 test" : "The 2026 season is sealed"}>
        {test2026 ? (
          <>
            <p>
              We set the rules and wrote every possible answer before looking, then scored the model
              once on the {n(test2026.winning.games)} regular-season games. No model here has been
              fitted on 2026.
            </p>
            <ul>
              {readings(test2026).map((r) => (
                <li key={r.title} className="border-t py-4">
                  <h3 className="font-semibold text-ink">{r.title}</h3>
                  <p className="mt-1">
                    <strong className="font-semibold text-ink">{r.answer}.</strong> {r.detail}
                  </p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>
            No 2026 result has been used to build or check the model. The 2026 teams in the app come
            from betting lines. When the regular season ends, we&apos;ll score the model on it once
            and post the result here, good or bad. It&apos;s the cleanest test we have left.
          </p>
        )}
        <p>
          <strong className="font-semibold text-ink">One season can&apos;t settle much.</strong>{" "}
          Scored on a single season, even a perfect model would look about{" "}
          {one(plan.average.by_chance)} points off by luck, more than our target of{" "}
          {TARGETS.calibration}. So we set new rules before opening it, including when the answer
          has to be &ldquo;can&apos;t tell&rdquo;:{" "}
          <Note file="nfl-2026-plan.md">the plan for 2026</Note>.
        </p>
      </Part>
    </>
  );
}
