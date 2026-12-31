# Gamecall: methodology

**Status:** Draft; the [data pipeline](../../pipelines/nfl/README.md), [win probability](../evals/nfl-win-probability-v0.md) and [fourth-down outcomes](../evals/nfl-fourth-down-outcomes-v0.md) and [coach grades](../evals/nfl-coach-grades-v0.md) are built · **PRD:** [Gamecall](../prd/nfl-decisions.md) · **Prior work:** [landscape](landscape.md)
**Data checked:** 2026-12-28

## In short

- **One engine, many decisions.** Every decision type answers the same question: what could happen next, how likely is each outcome, and what is each worth in win probability?
- **Win probability is three linked parts:** a first-down model, a kickoff bridge and an overtime model. A first-down model alone can't value an extra point.
- **Games are the unit of evidence, not plays.** Uncertainty comes from refitting on resampled games.
- **"Close" means more than one option is still in contention,** whether that's two or all of them.
- **Coaches are graded on the choice, not the result,** with shrinkage and ranges, from 1999.
- **Win probability and the three fourth-down models have been fitted.** Other numbers marked _start_ are starting values that evaluation may change.

A "point" always means one percentage point of win probability.

## 1. Decision engine

### The contract

```
game state → legal actions → outcomes and their chances (per action) → next states → win probability
```

For a state _s_ and an action _a_, the value is the average win probability over what could happen next:

V(s, a) = Σ P(outcome | s, a) × WP(next state)

The best action has the highest V. Win probability is always from the deciding team's side; when the ball changes hands it's one minus the opponent's.

### What a module supplies

| Part          | Job                                                           | Fourth down                           | After a touchdown                |
| ------------- | ------------------------------------------------------------- | ------------------------------------- | -------------------------------- |
| Legal actions | What's allowed here, and why something isn't                  | Go, field goal in range, punt         | Extra point, two-point try       |
| Outcome model | Chance of each result, for one model draw                     | Yards gained, make or miss, punt spot | Make or miss; defensive returns  |
| Transition    | Score, ball, clock, timeouts and possession after each result | First down, turnover, kickoff         | Kickoff, or end of regulation    |
| Success       | The plain-language rate to display                            | Converts, makes it                    | Makes it, converts               |
| Policy fields | The inputs that explain what coaches usually do               | Distance, field position, score, time | Score difference, time           |
| Flip inputs   | Which inputs may vary in the flip view, and by how much       | Distance, yard line, strength, clock  | Strength, conversion rate, clock |

Everything downstream reads only V for each action in each model draw, plus the choice made. So ranges, the clear or close label, the flip view and coach grading work for any module without knowing what kind of decision it is. A new module is accepted when it passes the shared contract tests: chances sum to one, every next state is valid, and every next state has a win probability.

Tendency modules (timeouts, challenges, run or pass) don't implement V. They can't be given a label or a coach score by accident.

### What would flip this call

Change one input at a time across a realistic range, hold the rest, and recompute. Report the nearest point at which either:

- the **best option** changes, or
- the **label** changes: an option enters or leaves contention.

Inputs are team strength (spread), distance, yard line, time, score and timeouts, plus the break-even success rate: how low the conversion chance could go before another option is better. If nothing in the range flips the call, say that. A two-input grid (distance by field position) is the visual version.

## 2. Data

### Source and license

- **Plays:** nflverse play-by-play, 1999 to present, about 45,000–50,000 rows a season, 372 columns.
- **Schedules:** `games.csv` from the `schedules` release of the same repository.
- **License, checked 2026-12-28:** the [nflverse-data](https://github.com/nflverse/nflverse-data) repository is marked CC BY 4.0, so credit is required. nflverse also says that NFL data accessed through its tools "belong to their respective owners" and are governed by their terms of use ([nflreadr](https://nflreadr.nflverse.com/)). The repository's license can't grant rights nflverse doesn't hold, so we follow both. The `nflfastR` and `nfl4th` code is MIT. The separate `nfldata` repository states no license, so we take schedules from `nflverse-data` instead.
- **In the repo:** derived tables and fitted models only. Raw plays are downloaded, pinned by hash and git-ignored, as in [ADR-003](../adr/003-aco-dataset-format.md).

### Fields we checked

We read 14 seasons (1999–2001, 2006, 2010, 2014, 2015, 2018, 2020 and 2022–2026) and, for schedules, every season. 2026 was still in progress.

| Need                          | Fields                                                                                    | Finding                                                                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coach                         | `home_coach`, `away_coach`                                                                | Filled for every game since 1999. 43 of 893 team-seasons have more than one coach, so we use the coach listed for each game                              |
| Team strength                 | `spread_line`, `total_line`                                                               | Filled for every game since 1999. Moneylines are absent before 2006 and incomplete until 2010                                                            |
| Timeouts                      | `posteam_timeouts_remaining`, `defteam_timeouts_remaining`                                | Present every season, blank only on rows that aren't plays                                                                                               |
| Roof                          | `roof`                                                                                    | Always filled                                                                                                                                            |
| Weather                       | `temp`, `wind`                                                                            | **Patchy.** 72–80% of plays through 2018 (indoor games are part of the gap), 38% in 2022, 19% so far in 2026. A free-text `weather` field starts in 2001 |
| Kicker                        | `kicker_player_id`, `kicker_player_name`                                                  | On kicking plays, every season                                                                                                                           |
| Win probability               | `wp`, `vegas_wp`, `wpa`                                                                   | On 98–99% of rows. Used for comparison, not as our model                                                                                                 |
| Extra points and two-pointers | `extra_point_attempt`, `extra_point_result`, `two_point_attempt`, `two_point_conv_result` | Present every season. 42 to 148 two-point tries a season in the sample                                                                                   |
| Conversion                    | `ydstogo`, `fourth_down_converted`, `fourth_down_failed`                                  | Present. Distance is in whole yards                                                                                                                      |
| Second-half kickoff           | none                                                                                      | No column for who receives. Read from the opening kickoff play, because `home_opening_kickoff` is wrong in 149 games                                     |
| Declined penalties            | `desc` only                                                                               | Mentioned in the play text on about 370–550 plays a season. Needs parsing                                                                                |
| Challenges                    | `replay_or_challenge`, `desc`                                                             | Challenges made are findable. Challenges considered aren't recorded                                                                                      |

**Known errors.** nflverse reported wrong running scores in 2001–02 Jacksonville home games and duplicated plays in `2011_13_DET_NO`, and [fixed them in nflfastR 7.0.0](https://github.com/nflverse/nflfastR/blob/master/NEWS.md). The pipeline tests that running scores reach each game's final score, and drops games that fail. All 7,512 games pass, so none are dropped.

**Version mixing.** nflfastR 7.0.0 changed most model columns, and the released files don't share one version: 1999 is 5.0, 2000 is 5.1, 2006–20 are 6.0 development builds, and the rest are 7.0. So we use none of its model columns as inputs, and the fields we do use must pass the same checks in every season. The pipeline records each file's version.

### Why rankings start in 1999

An early draft started in 2006. That was a convention, not a data limit: the paper we follow trains from 2006, and some columns we don't need were historically thin before then. The evidence favors 1999:

- Coach, spread and total are filled for every game since 1999.
- In 1999, 2000, 2002 and 2005, not one fourth-down kick, punt or go attempt lacked score, timeouts, spread or win probability.
- Starting in 2006 would drop 30 of 179 head coaches entirely and cut seasons from 33 more.
- Value over average compares a coach with the same season's league, so a 1999 coach isn't judged against 2025 habits.

**What 1999 costs.** The data has 1,845 games from 1999–2005, with field errors more likely and weaker play detail, so those seasons go through the score check above. The league went for it on about 12% of fourth downs then, against 23% in 2025, so there were fewer go decisions to learn from. If the 1999–2005 seasons fail the calibration check in section 6, rankings start at the first season that passes, and the page says why.

## 3. Models

### Win probability

**First-down model.** The chance the team with the ball wins, at the start of a first down, in regulation. Inputs: score difference, time left in the game and half, field position, both teams' timeouts, the spread faded by time left, home field, and who receives the second-half kickoff. First downs only, because nearly every state after a decision is one. The paper found this predicted better than training on all downs.

- Gradient-boosted trees over a simple score-and-spread baseline. A smooth additive model is the challenger; the simpler one wins ties. **The additive model tied; averaging it with small trees then beat it, so both ship** ([results](../evals/nfl-win-probability-v0.md#which-first-down-model)).
- **Can't-go-wrong rules:** more points, a better spread, better field position or more timeouts never lower win probability.
- **Exact cases are computed, not learned:** kneeling out a lead, a kick as time expires, the clock at zero.

### States the win probability model must cover

**A first-down model doesn't cover everything a try leads to.** After an extra point or two-point try, the next event is a kickoff, the end of regulation or overtime. None is a first down. Fourth-down field goals and touchdowns lead to the same places. So these states get their own handling:

| State after the decision                   | Valued by                                                                                                                                 | Evidence                                                                                             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| First down for either team                 | First-down model                                                                                                                          | Every regulation first down                                                                          |
| **Kickoff to come**                        | **Kickoff bridge:** the first-down model averaged over where the next drive starts, plus return touchdowns, kicks recovered and time used | About 2,200–2,700 first downs follow a kickoff each season, so these states are in the training data |
| Kickoff, kicking team trailing late        | Same, with onside kicks mixed in at the rate teams use them                                                                               | About 45–55 onside kicks a season, 2023–25                                                           |
| Kickoff with the half about to end         | Kickoff bridge with the clock run; at 0:00 in the second quarter, the second-half kickoff                                                 | Rules, plus time used per return                                                                     |
| Touchdown scored, try not yet taken        | The better of the two try options, from the try module                                                                                    | Computed                                                                                             |
| Regulation over, not tied                  | 1 or 0                                                                                                                                    | Exact                                                                                                |
| **Regulation over, tied (overtime start)** | **Overtime model** at the coin toss                                                                                                       | See below                                                                                            |
| Fourth down or try during overtime         | Overtime model at the current possession                                                                                                  | See below                                                                                            |
| Kickoff after a safety                     | Kickoff bridge with free-kick starting spots                                                                                              | Few plays, so a wide range                                                                           |

**Kickoff bridge.** It uses the full spread of starting spots, not the average, by kickoff rule era. In 2023 the middle 80% of drives after kickoffs that began with a run or pass started between the 24 and 27; in 2025, between the 20 and 40. An average hides that. `nfl4th` uses the average, so we test whether the spread improves anything and report it.

**Overtime model.** Overtime can't be learned from win-loss results alone. There have been 459 overtime games since 1999, and only 33 under today's rule that both teams get the ball. So we model how a drive ends (touchdown, field goal, no score) from regulation drives, then play out overtime under that season's rules. What a team needs changes how it plays, so four cases are told apart: an ordinary drive, tied when any score wins, down 1 to 3, and needing a touchdown. [The last split and its test](../evals/nfl-overtime-v0.md#the-fix-2026-12-30).

| Rule                                                   | Regular season | Playoffs     |
| ------------------------------------------------------ | -------------- | ------------ |
| Sudden death: any score wins                           | through 2011   | through 2009 |
| A first-drive field goal gives the other team a chance | 2012–2024      | 2010–2021    |
| Both teams get the ball                                | 2025 on        | 2022 on      |

Regular-season overtime is 10 minutes since 2017 and 15 before. A tie counts as half a win. Overtime starts are valued before the toss, averaging both results, with the spread setting team strength.

During overtime, a decision's value depends on whose turn it is. On the first possession the other team will get the ball. On the second, a team that trails must answer now or lose. After that the next score wins. **The app shows clear and close labels only once the next score wins.** Before that its ranges [didn't pass the test](../evals/nfl-overtime-v0.md), so it shows a warning instead.

**Tests that must pass before any extra-point answer ships:**

1. Every state reachable from both v1 modules gets a value; a missing state is an error, not a default.
2. Held-out calibration is reported separately for three slices: the first snap after a kickoff, tries in the last two minutes, and overtime starts.
3. Continuity: with a full quarter left, the value just before a kickoff matches the value of the drives that follow.
4. Hand-worked cases: down 1, 2 or 8 after a touchdown with no time left, and tied with no time left.

Very late tries are rare: 53 to 84 a season come in the last two minutes of the fourth quarter, and at most five with the clock at 0:00. Those answers rest on the rules and the overtime model, so their ranges should be wide.

### Go for it (fourth-down conversion)

- **Predicts where the play ends,** not just whether it converts: a touchdown, a first down and how far past the line, or a failure and where.
- **Trained on third and fourth downs together,** with a separate fourth-down curve. In 2023–25, teams converted 3rd-and-1 at 68–70% and 4th-and-1 at 66–73%: similar, not identical.
- **Inputs:** distance, room to the goal line, spread and total, score, the end of the half, and a desperation flag. **Era was tested and dropped:** once the total is in, it adds nothing. The separate fourth-down curve and the flag show no proven gain either ([results](../evals/nfl-fourth-down-outcomes-v0.md#does-it-convert)).
- One model for runs and passes in v1. **The split by run and pass comes later,** and carries its own selection problem: the defense reacts to what it expects.

### Field goals

- Make chance by distance, roof and era, falling smoothly.
- Teams try very long kicks mostly with a strong kicker, so observed long makes flatter the average. **The effect we can measure is small, and leaning only on shorter kicks predicted worse,** so every kick is used and the far end is steadied by the fact that nobody makes one from 75.
- Weather and the individual kicker were tested as additions. **Neither made it:** wind helps where it was recorded, but most recent games have no reading.
- A miss gives the ball to the opponent at the spot of the kick, or its 20 if that's better for it.

### Punts

The spread of where the opponent starts, by line of scrimmage, including touchbacks, blocks, return touchdowns and muffs. Recent seasons only, because net punting has improved: **the last four,** which beat the planned eight on seasons before 2024. Rare results still use eight.

### Extra points and two-point tries

- **Extra point:** make rate by rule era. The snap moved to the 15 in 2015, and the league rate fell from 99% in 2014 to 94% in 2015. It was 96% in 2024 and 2025.
- **Two-point try:** compare a small model of its own with the go model at 4th-and-goal from the 2, and keep the better on held-out seasons. With 130 tries in 2025, team effects are held close to average.
- Penalties that move the try are handled by the starting spot.

### Rule changes and recent seasons

Three tools, used for different things:

| Change                                                                                                            | Handling                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Extra point moved back (2015)                                                                                     | Hard break: never mix the two                                                                                             |
| Kickoffs: new format (2024); touchback to the 35 and onside any time when trailing (2025); onside any time (2026) | Hard break by season. Few seasons, so wide ranges                                                                         |
| Overtime rules (2010, 2012, 2017, 2022, 2025)                                                                     | Coded as rules, not fitted                                                                                                |
| Better kickers, better punting, more fourth-down attempts                                                         | Era terms, plus season weights that fade with age. The half-life is chosen on validation seasons (_start:_ eight seasons) |

Past decisions are graded under **their own season's rules and rates**. The decision tool uses the current season unless the reader picks another.

## 4. Uncertainty

### Game-level bootstrap

Every play in a game shares one winner, so 40,000 plays aren't 40,000 independent facts. The paper estimates there's about half as much information as the play count suggests.

1. Draw games with replacement until the resample has as many games as the original.
2. Refit the first-down model and every outcome model on that draw, together.
3. Repeat 200 times. Each draw is one complete, consistent version of the engine.
4. Value every option under every draw. Compare options **within** a draw, so shared errors cancel.

**On their own, these ranges are too narrow.** The paper reports this for its own version, which resamples games and then drives within games. We tested ours on simulated seasons where the true win probability is known, with a target of 88%. The 90% ranges held only 48% to 59% of the time, because every refit makes the same mistakes.

**So we add a margin for model error to each end.** It's larger late in one-score games and shrinks as a game is decided. We first planned to widen the ranges with smaller (fractional) resamples, but that only stretches what the refits already show, and needed longer ranges. Set on half the simulated situations, the margin brought the other half to 90%. [The test, the margins and the weak spots](../evals/nfl-range-coverage-v0.md).

**A second test narrowly missed.** On new situations and new simulated seasons, gaps held 88.3% of the time and chances of winning 87.4%, against a target of 88% for both. Clear calls were right 99.3% of the time. If teams convert 3.1 points more often than the model expects, gaps on fourth downs hold only 82%. The margins haven't been changed to fit. [The second test](../evals/nfl-range-recheck-v1.md).

**What it still doesn't cover:** mistakes the simulator can't show either, such as distance in whole yards or an unseen injury. We say this next to the ranges. Comparing with the challenger model and `nfl4th` gives a rough sense of its size.

### Clear and close

Works for any number of legal options.

1. Find the **best option:** highest value from the main fit.
2. For every other option, compute its **gap:** best minus that option, in each of the 200 draws.
3. Build 90% ranges for all the gaps **jointly**, then add the margin. With two rivals there are two chances to be wrong, so ranges are widened until all of them hold together 90% of the time. With one rival this is the ordinary range.
4. An option is **in contention** if its gap range reaches zero **or** its gap is under 0.5 points (_start_). Otherwise it's **ruled out**.
5. The best option is always in contention.

| Options in contention    | Label                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------- |
| Only the best            | **Clear**                                                                          |
| Two or more, but not all | **Close**, naming each one and what's ruled out                                    |
| All of them              | **Close**, worded "too close to call" (or "close" when only two options are legal) |

**Example** (made-up numbers). Going is best. The field goal trails by 1.1, range −0.6 to 2.9: in contention. The punt trails by 1.6, range −0.2 to 3.5: also in contention. All three are too close to call, even though the punt is behind the field goal. If the punt trailed by 4.0, range 2.1 to 6.0, the call would be close between going and kicking, with the punt ruled out.

Three details:

- Each option is compared **with the best**, not with its neighbor. Otherwise a chain of small gaps could join two options that are far apart.
- The half-point floor stops a tiny but precise edge from being called clear. The paper found gains under one point on 44% of fourth downs.
- We also show how often each option comes out best across the draws ("go 71%, field goal 24%, punt 5%"). That share never sets the label: three similar options could split it evenly or not for reasons unrelated to their gaps.

## 5. Team strength and in-game performance

**Pregame strength.** The spread enters win probability from the start, since it's well tested. For the outcome models, we test spread and total, then offense and defense ratings built only from earlier games.

**In-game performance.** Does it help to know a team has moved the ball well today? We test efficiency so far, shrunk toward the pregame view, and success on earlier short-yardage plays.

**The rule.** A feature stays only if it lowers log loss on validation seasons, the 90% range of the improvement (resampling games) excludes zero, and calibration doesn't get worse. Each candidate gets one final check on the test seasons. **Every result is published, including the features that failed.** So far [neither ratings nor today's play passed](../evals/nfl-team-strength-v0.md).

One caution: a good coach's team is favored partly because of the coach. The spread may absorb some of what grading tries to measure. Grades compare options within the same situation, which limits this, but doesn't remove it.

## 6. Evaluation

### Splits

By time, never at random, and whole games stay together.

| Use                          | Seasons   |
| ---------------------------- | --------- |
| Train                        | 1999–2021 |
| Tune, choose features        | 2022–2023 |
| Test                         | 2024–2025 |
| Sealed until the season ends | 2026      |

**2024–25 was meant to be scored once.** Win probability was scored on it twice, the fourth-down models once, and the [past-games check](../evals/nfl-past-games-v0.md) covers it too. Nothing was tuned on those scores, but it's no longer a fresh test. [The rules for 2026](../evals/nfl-2026-plan.md) are set in advance, because one season is too few to use the same targets.

After testing, the shipped models are refitted on all completed seasons with the same settings. Older seasons, which rankings depend on, are checked by leaving out one season at a time.

### What we report

- **Calibration curves** for win probability, conversion, field goals and tries: overall, by quarter, by score margin, for the kickoff and overtime slices, and for 1999–2005.
- **Brier score and log loss** with ranges from resampling games.
- **Against nflfastR:** the same plays, `wp` and `vegas_wp`. **This comparison favors nflfastR:** its published values may come from models trained on our test seasons. We say so, and use its method refitted on our training seasons if practical. Its values come from different versions by season, so we compare only within one version; 2024–25 share one.
- **Against `nfl4th`:** how often the best option agrees, overall and by label, distance, field position and quarter, and the average difference in the gain from going. Its models may also have seen the test seasons. Agreement isn't proof either is right; disagreements on clear calls are reviewed one by one.
- **Decisions themselves:** when teams chose an option, did they win as often as its value predicted?
- **Direction checks (monotonicity):** more points, more timeouts for the leader, a shorter distance or better field position never make things worse, tested on a grid.
- **Range coverage** from the simulation above.

All of it becomes the public **"How good is this model?"** page, generated from the evaluation output so the page can't drift from the results.

## 7. Coach grading

Every graded decision uses models that **didn't train on that game.** For the main value, games are split into five groups and each is valued by models fitted on the other four. For ranges, each game uses only the bootstrap draws that happened to leave it out, about 37% of them. The grades use 100 draws, so about 37 a game: close to the 39 the ranges were tested with. 200 would take over twice as long to value.

### Three scores

**1. Correct on clear calls.** Of the decisions labeled clear, how often the coach chose the best option. Shown with its count and range. Close calls aren't counted, whatever the coach chose. When a call is close but the coach picked a ruled-out option, that's listed separately as a **ruled-out choice**; its cost appears in score 2.

**2. Decision value over average.** This is the ranking score. For each decision:

value over average = V(chosen) − Σ (how often the league picks each option here) × V(that option)

- The league-average policy is a model of what coaches do in the same situation **that season**, fitted without the coach being graded.
- It's an expected value before the play, so whether the play worked doesn't matter.
- Summed over a season it's in points of win probability. **100 points is about one win.**
- Only calls the app would label count. Overtime until the next score wins and most of the last 2:15 of one-score games are left out, because the model gives no verdict there ([what that changed](../evals/nfl-coach-grades-v0.md#calls-with-no-verdict-dont-count)).
- Close calls count too. Their gaps are small, so they add little, and their uncertainty carries through.

**3. Luck.** Win probability after the play minus V(chosen): realized minus expected. It's shown to explain why a good call can look bad, and **never used for ranking.**

### Shrinkage and combining types

A coach faces about 126 fourth downs and 40 tries in a season (medians, 2023–25). That's a small sample, so raw averages are mostly noise. For each decision type:

shrunk average = w × coach's raw average, where w = skill variance ÷ (skill variance + noise variance ÷ number of decisions)

Average is zero by construction. Then:

**season total = Σ over types of (number of decisions × shrunk average for that type)**

- Types add directly, because each is already in points of win probability. No weights to choose: a type matters as much as the win probability at stake.
- Each type is shrunk by its own reliability. A type with no repeatable skill contributes close to zero rather than noise.
- We show the total, each type, and a per-100-decisions version for coaches with different numbers of chances.
- New modules join the total when they pass their own reliability test. Scores carry a version so totals aren't compared across different sets of types.

### The year-to-year test

If this measures something real about a coach, one season should help predict the next. For each type we correlate a coach's raw score in consecutive seasons with the same team, and compare odd and even games within a season. Those set the skill variance above.

- **Repeats:** show ranks with ranges.
- **Range includes zero:** show scores and ranges, **no ranks**, and say the difference between coaches can't be told from chance.

This is decided before looking at any coach's name. **The exact rules, committed before any score was worked out** (`pipelines/nfl/coaches/scoring.py`):

- A season counts in the test with at least 50 fourth downs, 15 tries, or 100 of both.
- A score repeats if the 90% range of its correlation between one season and the next, from resampling coaches, is above zero.
- Careers are compared per 160 decisions, about a season's worth, so a long career doesn't win by being long. Seasons are compared by their total.
- Each season's average decision scores exactly zero. **Added after a first look at the numbers:** the model of usual choices can't see everything a coach can, so the average coach came out about 3 points a season ahead. Taking each season's average off fixes that. It was found from the league total, not from any coach's rank.
- Skill variance is what consecutive seasons share (their covariance). Noise variance comes from how a coach's games differ within a season.

### How much depends on small go edges

[Real games didn't confirm](../evals/nfl-whole-engine-v0.md) the model's small edges for going for it, so the ranking is worked out two more ways:

1. **Only clear calls count.**
2. **Small edges for going don't count:** where going leads the best kick by under 1.5 points, the two are treated as equal.

The ranking **depends on them** if either way has a rank correlation under 0.8 with the main one, or keeps fewer than 7 of its top 10. If so, the page says it at the top. Also fixed before any score was worked out.

A third way, **cutting every edge for going in half**, was added after the first results, because the unexplained gap turned out to be largest at edges over 1.5 points. [Results](../evals/nfl-coach-grades-v0.md): the ranking stays within the limits all three ways.

**A harder check came later.** Those ways mostly rescale the scores. Taking a fixed amount off going everywhere is a fairer test, because the score largely follows how much more than usual a coach goes: [results](../evals/nfl-coach-checks-v1.md).

### Ranges for scores and ranks

For each draw, take one version of the models and see how far it moves each coach's score. Add what shrinkage says is still unknown about the coach: a normal spread with variance skill variance × (1 − w). Then rank everyone. The middle 90% of draws gives the range for each score **and each rank.** That covers both model error and a coach's small sample.

The first plan resampled each coach's games instead. That gives ranges that are too short around a shrunk score: with half the raw score shrunk away, they'd hold the truth 75% of the time. The version above holds it 90% of the time on made-up leagues (`pipelines/tests/test_nfl_coaches.py`).

**What it doesn't cover:** a mistake that every refit of the models shares, such as valuing going too highly everywhere. The check above is there for that.

### Decision swing per game

For each team in a game, add up V(best) − V(chosen): the points given up by decisions. The **decision swing** is the difference between the two teams. It answers "did decisions matter in this game, and who came out ahead?" The part from close calls is shown separately, because it may be nothing. It's in expected points, so it never says a decision lost the game.

### Teams and the league

A team's season is its coaches' seasons added up: undo each one's shrinking, add, and shrink the sum by the same rule. Teams get ranks only if they pass the coaches' year-to-year test, and [they do](../evals/nfl-trends-v0.md). A centred score can't show the whole league improving, so the league trend is the share that went when the model clearly said go, and the points given up per game.

### Who made the call

The head coach is the **decision-maker of record**, not always the person who decided. Coordinators, analytics staff and quarterbacks influence calls, and some coaches hand off game management. From 2026 a coach's designee may throw the challenge flag ([ESPN](https://www.espn.com/nfl/story/_/id/49575837/nfl-allow-coach-designee-initiate-replay-challenges)). So a grade describes a team's decisions under a coach. The rankings page says this next to the table, not in a footnote.

## 8. Selection bias in go-for-it attempts

Teams don't go for it at random, so the attempts we see aren't a fair sample of the ones we ask about.

| Source of bias                                                                           | Likely direction                            | What we do                                                                                    |
| ---------------------------------------------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------- |
| "4th-and-1" may be two inches or a yard and a half; teams go more on the short ones      | Makes going look too good                   | Train with third downs, where nearly everyone runs a play. State the limit on every 4th-and-1 |
| Better offenses go more often                                                            | Makes going look too good for average teams | Adjust for spread and total; test offense strength                                            |
| Long attempts happen mostly when trailing late, against defenses guarding something else | Makes long attempts look too good early on  | A separate desperation term, so late rates don't leak into the first half                     |
| Coaches go when they have a play they like                                               | Makes going look too good                   | Can't be seen. Covered by the sensitivity check                                               |
| Fakes, botched snaps and penalties before the snap                                       | Either way                                  | Written rules for what counts as an attempt, tested on real plays                             |

Third downs help but aren't a cure: a defense may play 3rd-and-2 and 4th-and-2 differently, which is why fourth downs keep their own curve.

**Sensitivity check.** We can't remove bias we can't see, but we can show how much it would take to matter. For every go recommendation we report the break-even conversion rate, and mark it **fragile** if lowering the conversion estimate by 3 points (_start_) would change the best option. The model page reports how many clear go calls are fragile. We also compare predicted and actual conversions in the situations where teams rarely went before 2018 and often do now: if hidden selection were strong, rates there should have fallen as attempts rose. **They didn't, but selection does show another way:** attempts in spots where the league rarely goes convert more often than the model expects, most of all on 4th and 1 ([results](../evals/nfl-coach-checks-v1.md#do-picked-spots-flatter-going-for-it)).

## Assumptions and build order

The confirmed assumptions and the build order are in the [PRD](../prd/nfl-decisions.md#assumptions).
