# PRD: Fourth Down, an NFL decision tool

**Status:** Steps 1 to 12 built ([build order](#build-order)). Public. Next: the 2026 test · **Owner:** Dan Watson · **App:** `apps/gamecall` (built as Gamecall) → fourthdown.danwatsonlabs.com
**Pipeline:** `pipelines/nfl` · **Method:** [methodology](../nfl/methodology.md) · **What exists already:** [landscape](../nfl/landscape.md)

Set the game situation. See every decision the coach could make, how often each one works, what it does to the chance of winning, and how sure the model is. Then see which coaches make these calls well.

## Problem

Fourth-down numbers are everywhere on Sundays, and most arrive as one confident figure: "Go for it, +2.1%." Three things are missing:

1. **How sure is it?** One study found that only 48% of fourth-down decisions from 2018 to 2022 could be called with confidence, and 27% were uncertain ([Brill, Yurko and Wyner](https://arxiv.org/abs/2311.03490)). A viewer can't tell a clear call from a coin flip.
2. **What would change it?** The answer depends on the teams, the clock and the yard line. A single number hides how close it is to flipping.
3. **Who decides well?** Coach rankings often measure how _aggressive_ a coach is, or mix in whether the play worked. Neither is the quality of the decision.

## Who it's for

- **Fans** who want to settle "should they have gone for it?" and send the link.
- **Analysts and writers** who want the evidence, the sample sizes and the data behind a call.
- **Hiring managers** in sports tech and analytics, judging the modeling, the honesty about uncertainty and the product.

## What it does

### 1. The decision tool

**The inputs.** Score, quarter and time, timeouts for each team, down, distance, field position, who gets the second-half kickoff, home or away, roof, season rules, and the strength of the team and its opponent (entered as a point spread, with plain labels such as "slight favorite"). Every input has a sensible default, so a reader can change two things and get an answer. Impossible states are refused with the reason.

In v1 every game uses the current season's rules (assumption 18), so season rules aren't an input.

**Overtime** covers fourth downs and the choice after a touchdown, under regular-season rules. It has its own ten-minute clock and two timeouts, and asks one more thing when the score is level: is this the first possession, or does the next score win? Once the next score wins, answers get clear and close labels. Before that they carry a warning instead, because [the ranges didn't pass their test](../evals/nfl-overtime-v0.md). Not covered: playoff overtime, earlier downs, kickoffs, and past overtime plays, which had other rules. Similar situations are hidden for the same reason.

**The answer, takeaway first.** One sentence on top: "Go for it. It's worth about 3 points of win probability over a field goal." Then one row per available decision:

| Shown for each option         | Example                                 |
| ----------------------------- | --------------------------------------- |
| Success rate                  | Converts 58% of the time                |
| Win probability if chosen     | 61%                                     |
| Change against the best other | +3.0 points                             |
| Uncertainty                   | A 90% range, drawn as a band, in points |

_(Numbers in this section are made up to show the layout.)_

**The label.** Every answer is **clear** or **close**. "Close" names every option still in contention, not just two: "Close: go and field goal. Punting is out." or "Too close to call: all three are within the model's uncertainty." The rule is in the [methodology](../nfl/methodology.md#clear-and-close).

**What would flip this call.** Under the answer, the nearest changes that would alter it: "A field goal is better at 4th-and-4 or longer", "or if they convert less than 51% of the time", "or if they were 6-point underdogs".

In the preview, each change is a button that applies it. The search uses the shipped fit alone, so it finds where the best option changes, not yet where the label does. When the options are too close to separate, only the break-even rate shows.

### 2. Similar situations

The real plays behind the answer. A list of past decisions in comparable spots, with what the coach chose and what happened, and the sample size in large type. If the filter finds too few, it widens one step at a time and says what it loosened. When few comparable plays exist, the page says the answer rests on the model rather than on examples.

**Built** under every fourth-down and extra-point-or-two answer. It starts from 2018 on and widens below 20 plays: yard line, distance, older seasons, score, then time. Tries count from 2015, when the extra point moved back. Team strength and timeouts aren't matched, and the page says so.

These are evidence, not the calculation: raw averages of similar plays are biased by which teams chose to go ([why](../nfl/methodology.md#8-selection-bias-in-go-for-it-attempts)).

### 3. Rankings: teams, seasons and coaches

- Ranked by **decision value over average**, in points of win probability, where 100 points is about one win. Total and by decision type.
- Beside it, the **correct-on-clear-calls rate** with its count ("41 of 48").
- **Luck** is shown in its own column and never used to rank.
- Every rank has a range ("4th, likely 2nd to 13th"). If a score turns out not to repeat from year to year, it's shown as a range with no rank.
- **Trends** by season for a coach, a team and the league, from **1999** on ([why 1999](../nfl/methodology.md#why-rankings-start-in-1999)).
- The page says that the head coach is the decision-maker of record, and that coordinators and analytics staff influence calls.

**Built.** Coaches, teams (a page each, with the coaches behind every stretch) and the league. Team scores repeat a little, so they have ranks, shown as ranges. The league trend uses counts and costs, since scores are centred on each season ([results](../evals/nfl-trends-v0.md)).

**Built: the costliest and smartest calls,** by season, team and playoffs. Ranked by win probability against the best other option, never by how the play turned out. Clear calls only, and a smart call must be one that fewer than half the league would have made there ([results](../evals/nfl-calls-v0.md)).

### 4. "Would you make the call?"

**Skipped for now** ([build order](#build-order)).

A quiz of ten real situations with team, date and result hidden. Pick an option, then see the model's answer, what the real coach did, how often the league chose each option, and what happened. At the end: how often you matched the model on clear calls, against the coaches who faced the same ones. On a close call, any option in contention counts as right.

### 5. Share links

A link holds the full game state and the model version, so a friend sees the same situation. If the model has changed since, the page shows the current answer and says so. The preview card shows the situation, the answer and its clear or close label.

**Built.** The answer is never in the link, since anyone could edit it. The server works it out again for the card, with the same engine the page uses ([ADR-020](../adr/020-gamecall-share-links-and-cards.md)). A damaged link opens a fresh board and says so. Past games and coach pages have cards too.

### 6. "How good is this model?"

A public page: calibration charts, error scores against nflfastR, agreement with `nfl4th`, how often our ranges held up, and what we tested and dropped. An **open decisions dataset** is linked from it at launch.

**Built** at `/model`. Numbers come from the JSON files in `docs/evals`; `nfl.scores` collects the ones that live only in the notes' tables. Not measured yet: the reader test and speed on a real phone.

## Decision catalog

Readiness: **A**, the outcomes and the choice are both recorded in clean fields. **B**, usable with real work (text parsing, or few seasons under current rules). **C**, the choice or its alternatives are mostly unobserved, so only tendencies are defensible.

| Decision                             | Options                          | Readiness | When  | Why                                                                                                                       |
| ------------------------------------ | -------------------------------- | --------- | ----- | ------------------------------------------------------------------------------------------------------------------------- |
| Fourth down                          | Go, field goal, punt             | A         | v1    | About 4,000 decisions a season; 931 went for it in 2025                                                                   |
| After a touchdown                    | Extra point, two-point try       | A         | v1    | Both recorded since 1999; the extra point moved back in 2015. Only 130 two-point tries in 2025, so rates have wide ranges |
| Accept or decline a penalty          | Accept, decline                  | B         | Later | Accepted penalties have fields; declined ones appear only in the play text                                                |
| Kickoff                              | Deep, short or touchback, onside | B         | Later | Rules changed in 2024, 2025 and 2026, so only recent seasons apply, and the kicker's intent isn't recorded                |
| Timeouts and clock                   | Use, hold; hurry, drain          | C         | Later | We see timeouts used, not the ones considered                                                                             |
| Replay challenge                     | Challenge, hold                  | C         | Later | We see challenges made, not the ones passed up. Since 2026 a designee may throw the flag                                  |
| Early-down run or pass               | Run, pass                        | C         | Later | The play called depends on the defense shown and on personnel we can't see                                                |
| Specific play design                 | n/a                              | n/a       | Never | Needs film and tracking data                                                                                              |
| Anything needing inches or positions | n/a                              | n/a       | Never | Public data records whole yards                                                                                           |

**Later** items rated C ship as **situational tendencies with wide uncertainty, not advice**: "Teams in this spot pass 62% of the time", never "you should pass". They carry no clear or close label and don't count toward coach scores.

**Added early to the preview:** the tool now covers first to third down, the try after a touchdown and the kickoff, not only fourth down. Run or pass leads with what teams do, then how runs and passes have worked out since 2018. Kickoffs compare deep and onside only, since a short kick isn't recorded as a choice.

## v1 scope

- Fourth down and extra point versus two, in regulation and overtime. _In overtime: regular season only, with clear and close labels once the next score wins._
- The decision tool with ranges, the clear or close label and the flip view.
- Similar situations, rankings with trends, share links, the model-quality page and the dataset.
- Phone first, checked at 375px. Keyboard and screen-reader usable. Ranges never rely on color alone.
- No accounts, no database and no AI calls. Once the 2026 test has been run, the season is added weekly, [by hand](../../pipelines/nfl/README.md#the-weekly-update).
- Footer: the case-study link (`<CaseStudyLink slug="fourth-down" />`) and the unofficial notice below.

## Names, marks and wording

- **Team abbreviations only** (DET, KC). No team or league logos, wordmarks, uniforms or trademarks in the app, share cards or app name.
- **Footer on every page:** "Unofficial. Not affiliated with or endorsed by the NFL or its teams."
- **Results are model estimates.** Write "the model estimates", not "the right call was". A coach's grade describes calls under this model, not the person's ability.
- Coaches' real names appear as public record, with no photos or likenesses.
- Data credit to nflverse on the data page. The underlying NFL data belongs to its owners and is governed by their terms ([details](../nfl/methodology.md#source-and-license)).
- This differs on purpose from [ADR-011](../adr/011-gameto11-names-likeness-teams.md), which chose no disclaimer for Game to 11. That decision covers only that app.

## Non-goals

- Not a live in-game product. Answers use the state you enter.
- Not betting advice. The spread is an input for team strength, never an output.
- No play design, no player tracking, no injury or lineup adjustments.
- No single "best coach" claim that the ranges don't support.

## Success measures

- **Accuracy:** on held-out 2024–25 games, win probability log loss is no worse than nflfastR's `vegas_wp` beyond sampling error, and calibration error is under 1.5 points.
- **Honest ranges:** in simulation, 90% ranges contain the truth at least 88% of the time.
- **Agreement:** our best option matches `nfl4th` on at least 90% of calls we label clear. Every larger pattern of disagreement is explained on the model page.
- **Readers:** three testers can say, from a phone screen alone, what the model prefers, whether it's close, and one thing that would flip it.
- **Speed:** changing an input updates the answer in under half a second on a phone.

## Assumptions

All 18 confirmed by Dan on 2026-12-28. Values marked as starting points can still change with evaluation.

**Product**

1. The name is Fourth Down, the address `fourthdown.danwatsonlabs.com` and the case-study slug `fourth-down`. Folders and packages keep the first working name, `gamecall`.
2. The unofficial footer applies here, although ADR-011 chose none for Game to 11.
3. Coaches' real names are shown, without photos.
4. Team strength is entered as a point spread, because that's what the data has back to 1999.
5. v1 uses no AI features and no database.
6. The dataset is published under CC BY 4.0 with credit to nflverse. It holds our estimates plus game, team, season, situation and choice, but not full play rows or play descriptions.
7. Similar situations show facts about each play in our own words, not the source's play text.

**Rankings**

8. Rankings start in 1999, not 2006.
9. Playoff decisions count, and can be filtered out.
10. A coach is graded on the games they're listed for, so an interim coach gets their own row. Ranks need at least 100 graded decisions; anyone below that is listed unranked. Calls the app gives no verdict on aren't graded (decided 2026-12-30).
11. Total score adds the decision types in win-probability points. Clear-call rate and luck stay out of it.

**Model**

12. "Clear" needs a joint 90% range above zero **and** a lead of at least 0.5 points over every other option. Otherwise "close".
13. 200 game-level resamples for the full version, 50 for the first slice. Coach grades use 100 ([why](../nfl/methodology.md#7-coach-grading)).
14. Train through 2021, tune on 2022–23, test on 2024–25. The 2026 season stays sealed until its regular season ends (changed 2027-01-01; it was the whole season).
15. Overtime ties count as half a win.
16. No weather in v1: temperature and wind are missing for a fifth or more of plays in every season sampled, and for most of 2022 and 2026.
17. Models are fitted in Python and exported as compact files. Whether they run in the browser or on the server was decided in step 4: [the browser](../adr/018-gamecall-runs-in-the-browser.md).
18. The preview picks real teams from any season since 1999, so a team can meet another era or its own past. Point spread and expected total come from each season's betting lines ([how](../../pipelines/nfl/README.md)), and the reader can change the spread. Teams are measured against their own season, so eras count as equally good, and every game uses 2026 rules. Season stats are shown for context and don't move the odds. Codes, cities and team colors only: no team logos.
19. The success-measure thresholds above are starting targets.

## Build order

One session per step. A working slice ships as soon as the first outcome models exist, so the product gets tested before the rest of the modeling is built on it.

**Built**

| Step | Session                    | Done when                                                                                                                                                                                                                               |
| ---- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Data pipeline              | Plays and schedules pinned by hash, field checks as tests, a derived decisions table, raw plays out of git                                                                                                                              |
| 2    | Win probability            | First-down model, kickoff bridge and overtime model fitted; every state in the [coverage table](../nfl/methodology.md#states-the-win-probability-model-must-cover) has a value and a test                                               |
| 3    | Fourth-down outcome models | Go, field goal and punt fitted and checked on held-out seasons                                                                                                                                                                          |
| 4    | **Thin working slice**     | Fourth-down go, kick or punt with a basic range (50 game resamples, marked "preview, not yet calibrated"), live at an unlisted, no-index URL. Includes the runtime ADR. Two or three people try it                                      |
| 5    | Full engine                | Module contract, extra point versus two, 200 resamples, tested ranges, clear and close, flip view                                                                                                                                       |
| 6    | Evaluation                 | Test-season scores, nflfastR comparison, `nfl4th` agreement, team-strength and in-game tests, written up in `docs/evals`                                                                                                                |
| 7    | Coach grading              | **Built.** Three scores, shrinkage, rank ranges and the year-to-year test, 1999 on. [Results](../evals/nfl-coach-grades-v0.md)                                                                                                          |
| 8    | Full decision tool         | **Built.** Both v1 decisions, share links and preview cards ([how](../adr/020-gamecall-share-links-and-cards.md)).                                                                                                                      |
| 9    | Rankings                   | **Built with step 7.** Coach list and coach pages                                                                                                                                                                                       |
| 9a   | Teams and the league       | **Built.** Team grades by season since 1999, and how the league's decisions changed. [Results](../evals/nfl-trends-v0.md)                                                                                                               |
| 9b   | Past games                 | **Built.** Added 2026-12-29: any game since 1999, play by play, with each side's chance of winning and every fourth down and try graded. [Storage](../adr/019-gamecall-past-games-as-files.md), [checks](../evals/nfl-past-games-v0.md) |
| 9c   | Best and worst calls       | **Built.** The costliest and smartest calls since 1999, by season, team and playoffs. [Results](../evals/nfl-calls-v0.md)                                                                                                               |
| 9d   | Similar plays              | **Built.** The real plays behind an answer, with what coaches chose and what happened                                                                                                                                                   |
| 9e   | Model page                 | **Built.** "How good is this model?", with every number read from `docs/evals`                                                                                                                                                          |

**Next, in this order** (set 2026-12-30)

| Step | Session       | Done when                                                                                                                                                                              |
| ---- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 10   | Late-game fix | **Built.** The jumps and misses late in one-score games are fixed, or shown not to be fixable with real games                                                                          |
| 11   | Overtime      | **Built.** The tool answers in overtime. The ranges were tested there and [hold up once the next score wins](../evals/nfl-overtime-v0.md). Before that it shows a warning and no label |
| 12   | Public launch | **Built.** Open dataset, case study, listed on danwatsonlabs.com, search engines allowed                                                                                               |
| 13   | 2026 test     | **Ready to run.** When the regular season ends: score the model once, publish the result, then add 2026 to the app each week                                                           |

**Skipped for now,** by Dan's decision on 2026-12-30: the quiz, penalties and kickoffs. The kickoff answer already in the tool stays.

The step 4 URL is hidden, not protected: anyone with the link can open it. Nothing on it is private.
