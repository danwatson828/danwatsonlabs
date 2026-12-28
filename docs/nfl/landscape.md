# NFL decision tools: what exists, and what we add

**Checked:** 2026-12-28 · **PRD:** [Gamecall](../prd/nfl-decisions.md) · **Method:** [methodology](methodology.md)

## In short

- **The calculation is a solved problem in public.** `nfl4th` does it well, in the open, and since version 2.0 it includes a game-level bootstrap. We should match it, not claim to beat it.
- **What's missing is around the calculation.** We found no product here that puts uncertainty first for an ordinary reader, shows what would flip a call, and grades coaches with ranges on both scores and ranks.
- **Aggressiveness isn't quality.** The best-known coach metrics from PFF and Football Outsiders/FTN measure how often a coach goes for it against the norm. Both say so themselves.

"Not published" means we didn't find it in the public sources listed, not that it doesn't exist.

| Product                       | Decisions                 | Method public?      | Shows uncertainty?                  | Grades coaches?              |
| ----------------------------- | ------------------------- | ------------------- | ----------------------------------- | ---------------------------- |
| Next Gen Stats Decision Guide | 4th down, PAT or two      | Partly              | Not in the sources read             | Trend statistics in articles |
| ESPN Analytics                | 4th down, two-point chart | Inputs only         | Not discussed in its method article | Yes, a 2021 ranking          |
| `nfl4th`                      | 4th down, two-point       | Yes, open source    | Yes, optional bootstrap             | No, but it supplies the data |
| NYT 4th Down Bot              | 4th down                  | Yes, code public    | No                                  | No                           |
| PFF aggressiveness            | 4th-down go rate          | Outline             | No                                  | Teams, on tendency           |
| FO/FTN Aggressiveness Index   | 4th-down go rate          | Outline             | No                                  | Yes, on tendency             |
| Brill, Yurko and Wyner        | 4th down                  | Yes, paper and code | Yes, the point of the paper         | Yes, on confident calls      |

## Reviews

### NFL Next Gen Stats Decision Guide (NFL with AWS)

- **Models:** win probability for each option on fourth down and after a touchdown. Separate conversion models for fourth downs and two-point tries, plus a field goal model from 2019. Conversion inputs include distance measured in inches from tracking data and the strength of the offense, quarterback and defense.
- **PAT version:** compares the extra point with going for two. The launch article's example gives a two-point try a 64% chance and the extra point 91%, for a gain of 1.3 points of win probability from going.
- **Exposes:** a recommendation and the win probability of each option, on broadcasts, social posts and NFL.com articles.
- **Limits:** training seasons, calibration and error aren't in the articles we read, and no ranges are shown. The public can't enter a situation. Its trend statistics use a 2-point edge as a threshold.
- **Sources:** [NFL.com launch article](https://www.nfl.com/news/introducing-the-next-gen-stats-decision-guide-a-new-analytics-tool-for-fourth-do) · [AWS on the conversion model, 2021](https://aws.amazon.com/blogs/machine-learning/next-gen-stats-decision-guide-predicting-fourth-down-conversion)

### ESPN's model and coach rankings

- **Models:** win probability for go, kick and punt from score, distance, yard line, clock, timeouts, pregame win probability and the strength of the units on the field. Brian Burke built the original.
- **Exposes:** broadcast graphics, a [decision page](https://www.espnanalytics.com/decision), and a cheat sheet that covers two-point choices.
- **Coach ranking (December 2021):** covers 2017–21 with each coach's then-current team. Uses win probability lost to errors, the rate of non-obvious errors, and actual minus expected conversions. Agreement with the model counts for two-thirds and **conversion success for one-third**, so results of plays are part of the grade.
- **Limits:** the model is proprietary. The method article gives no uncertainty and no cutoff for a toss-up. The ranking shows no ranges, and we found no newer edition.
- **Sources:** [method article, 2024](https://africa.espn.com/nfl/story/_/id/39379626/nfl-analytics-models-fourth-graphics-method-decisions-punt-field-goal-go-it) · [coach ranking, 2021](https://africa.espn.com/nfl/story/_/id/32706688/how-good-your-nfl-coach-fourth-downs-rank-all-32) · [cheat sheet](https://global.espn.com/nfl/story/_/id/33059528/nfl-game-management-cheat-sheet-punt-go-kick-field-goal-fourth-downs-plus-2-point-conversion-recommendations)

### `nfl4th`, and Ben Baldwin's calculator and bot

The closest thing to what we're building, and our benchmark.

- **Models (version 2.0):** win probability trained on first downs since 1999, with the point spread; where a go attempt ends, from about 200,000 third and fourth downs since 2001; punts from the last eight seasons; field goals by distance, roof and era, corrected for only good kickers trying long ones. Two-point tries use the go model. Overtime follows each season's rules.
- **Exposes:** an R package with win probability and success rates for every option. `add_4th_probs(bootstrap = TRUE)` revalues each play under 200 refits on resampled games, and returns how often the best option holds and an 80% range for the gain from going.
- **Limits, by its own account:** it knows the teams only through the spread and total; its go model has run about 3.5 points high on late 4th-and-8 to 10 since 2020; its bootstrap covers sampling error, not errors every refit shares. It's an R package, so a fan can't easily use it.
- **Calculator:** the public [web calculator](https://rbsdm.com/stats/fourth_calculator/) **has been retired** and points to a box-score app for specific games.
- **Bot:** its code is public. We didn't confirm where it posts now.
- **Sources:** [package README](https://github.com/nflverse/nfl4th) · [how it works](https://www.nfl4th.com/articles/articles/how-nfl4th-works.html) · [change log](https://github.com/nflverse/nfl4th/blob/master/NEWS.md)

### NYT 4th Down Bot

- **Models:** expected points for most of the game, then win probability from about 10 minutes left in the fourth quarter. Built in 2013 by The New York Times with Brian Burke. A 2015 upgrade added team strength.
- **Exposes:** a live verdict for each fourth down, in a character's voice. It showed that a personality can carry a statistical message.
- **Limits:** no ranges. The public code needs Python 2.7 and a paid play-by-play file for 2000–2014. The account said it was sitting out the 2017 season; we found nothing showing it running since, and no formal retirement notice.
- **Sources:** [Nieman Lab, 2013](https://www.niemanlab.org/2013/12/yes-the-vikings-should-have-gone-for-it-on-4th-down-and-a-new-york-times-robot-knows-why/) · [Nieman Lab, 2015](https://www.niemanlab.org/2015/10/faster-stronger-and-with-better-kickers-the-new-york-times-4th-down-bot-gets-an-upgrade/) · [code](https://github.com/TheUpshot/4thdownbot-model)

### PFF fourth-down aggressiveness

- **Models:** how often teams usually go for it given field position, score, time, timeouts and distance, from every game since 2006.
- **Exposes:** each team's rate against that norm, with labels from "daring" to "conservative".
- **Limits:** PFF says it doesn't measure whether a decision was correct. Early-season values rest on a handful of attempts, with no ranges. Label cutoffs aren't published.
- **Source:** [PFF, 2024](https://www.pff.com/news/nfl-fourth-down-aggressiveness-week-3)

### Football Outsiders Aggressiveness Index, now at FTN

- **Models:** how often a coach goes for it against how often coaches historically do in the same spots. 1.0 is average. Some score and clock situations are excluded.
- **Exposes:** a yearly coach ranking. For 2025, Dan Campbell led full-season coaches at 2.02.
- **Limits:** tendency, not quality, as its author says. The baseline is coaches since 2018, and go rates have risen, so nearly every 2025 coach is above "average". No ranges.
- **Status:** Football Outsiders' site went offline in 2023. Aaron Schatz publishes the index at FTN.
- **Source:** [Schatz on 2025 coaches](https://sports.yahoo.com/articles/most-aggressive-coaches-2025-142731211.html)

### "Analytics, have some humility" (Brill, Yurko and Wyner)

Published in _The American Statistician_ in 2025. The figures below were checked against version 6 of the paper.

- **Models:** first-down win probability (XGBoost) from 229,635 first downs in 4,101 non-tied games, 2006–2021. Conversion borrows strength from third downs. Field goals and punts adjust for the kicker and punter.
- **Uncertainty:** 101 refits. Each resamples games, then drives within games. The authors note this still gives ranges that are too narrow, so they widen it with a fractional bootstrap.
- **Findings for 2018–2022 fourth downs:**
  - They were confident in 48% of decisions; 27% were uncertain. "Confident" means at least 83% of refits agree with the best option, "uncertain" fewer than 67%.
  - The estimated gain was under 1 point on 44% of plays and under 4 points on 87%.
  - On confident calls, coaches were right 91% of the time when they should kick and 49% when they should go.
  - Because all plays in a game share one result, there is about half as much information as the play count suggests.
- **Coach grading:** ranks coaches on confident calls only, and argues they shouldn't be penalized on uncertain ones. We adopt this.
- **Limits, by its own account:** covers sampling error, not a wrong model. Distance is in whole yards and the play call is unseen. If teams change behavior, win probability changes too. No two-point decisions.
- **Source:** [arXiv 2311.03490](https://arxiv.org/abs/2311.03490)

## What we're building that's different

1. **Uncertainty up front.** A game-level (cluster) bootstrap isn't new: the paper and `nfl4th` both have one. Ours is the first thing on the screen, for a reader who has never seen a confidence interval, and it covers coach scores and ranks as well as single plays. "Close" names every option still in contention.
2. **What would flip this call.** The nearest change in distance, field position, clock, team strength or conversion rate that would alter the answer.
3. **Coaches graded on decisions, not results.** Value over the league-average policy, shrunk toward average where the sample is thin, with ranges on both the score and the rank. Luck is separated and labeled.
4. **Similar plays as evidence.** The real decisions behind the answer, with sample sizes, and a plain statement when there aren't many.
5. **An open decisions dataset.** Every graded decision since 1999, with each option's value and range, as a plain file with a data dictionary.
6. **A quiz.** You against the model and the coaches who faced the same call.

Items 2, 3 and 6 are the ones we didn't find elsewhere in this form. That's a claim about the products reviewed here, not about everything ever built.

## What we're deliberately not competing on

- **Tracking-data precision.** The NFL measures distance in inches. We have whole yards, and we say so on every 4th-and-1.
- **Live speed.** Broadcast tools answer in seconds. We answer the situation you type in.
- **Raw accuracy against `nfl4th`.** The target is to match it within sampling error and explain where we differ.
- **Proprietary player grades and lineup strength.** We use public team strength only.
- **Play design.** What to call on 4th-and-2 is out of scope.
- **Measuring aggressiveness.** PFF and FTN already do. We may show go rate as context, never as a grade.
