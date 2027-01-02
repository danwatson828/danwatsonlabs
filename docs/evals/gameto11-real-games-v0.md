# Does the one-on-one model call real one-on-one games?

**Status:** Run once, 2027-01-01. Shown in Game to 11 at `/real-games`.

**No.** It picked 27 of 52 winners, and its Brier score was 0.253 against a coin flip's 0.25. By the rule below, it doesn't beat a coin flip.

| How winners were picked           |    Right |
| --------------------------------- | -------: |
| **Game to 11's engine**           | 27 of 52 |
| Better season (Game Score per 36) | 27 of 52 |
| Higher seed (two No. 2s left out) | 30 of 51 |

| Engine's chance for its favorite | Games | Said | Won |
| -------------------------------- | ----: | ---: | --: |
| 50 to 65%                        |    34 |  58% |  15 |
| 65 to 80%                        |    15 |  73% |  10 |
| 80% or more                      |     3 |  82% |   2 |

- **Gain on a coin flip:** −0.003 (90% range −0.036 to +0.030). If its chances were exactly true it would gain 0.027, so 52 games can't rule that out by this score.
- **It's probably too sure.** With true chances it would get about 33 right, and 27 or fewer 4.7% of the time.
- **Real games were more lopsided** than the average margins it predicts: winners won by 6.4.

**Rules, set before any prediction was run.**

- **Games:** all 52 played in Unrivaled's 2025 and 2026 one-on-one tournaments. Walkovers and byes are out.
- **Model:** Game to 11's engine, version 0.8.0, with no number changed. Only the game's rules change to match the tournament: twos and threes, first to 11 with no win-by-2, make-it-take-it. The finals went to 8 in 2025 and 7 in 2026, the targets reports give that fit the scores.
- **Players:** rated the way the app rates everyone who isn't hand-rated, against WNBA players of the same season. Only seasons finished before the event count: the 2024 season for February 2025, and 2024 and 2025 for February 2026.
- **Main score:** Brier score against a coin flip's 0.25. We say it beats a coin flip only if the 90% range of the gain, from resampling whole matchups, leaves out zero.
- **Also reported:** games called right, the same for the higher seed and for the better season, and whether favorites win as often as it says.
- **Nothing is refitted to these games afterward.** 52 is too few to tune on and test on.

## What this does and doesn't test

- **WNBA players, not NBA.** Each is rated against her own league from ESPN's season totals. Listed sizes are moved by the gap between the leagues' averages, so the engine's athletic estimates start from an average player. Matchup edges are differences, so the shift cancels out.
- **Box scores only.** No hand ratings, signature moves, awards or intangibles. Featured players in the app have those, and this says nothing about them.
- **Not modeled:** the 7-second shot clock and the 10-minute limit. Who started with the ball isn't reported, so each chance averages both starts.
- **One player drives a lot of it.** Aaliyah Edwards won six games as the engine's underdog.
- **Sources disagree** on the last game of the 2025 final (8–0 or 9–0), and no report gives the score of the last one in 2026. Winners are never in doubt.

Scores: [CBS Sports](https://www.cbssports.com/general/news/unrivaled-1-on-1-tournament-bracket-rules-schedule-first-round-matchups-prize-pool/), [Bleacher Report 2025](https://bleacherreport.com/articles/25154720-unrivaled-2025-napheesa-collier-wins-1-vs-1-bracket-and-200k-prize-money) and [2026](https://bleacherreport.com/articles/25397089-chelsea-gray-wins-200k-prize-money-angel-reese-reacts-stars-win-unrivaled-1-vs-1-bracket), [Unrivaled](https://www.unrivaled.basketball/news/first-round-of-1-on-1-tournament-delivers-shutout-upsets-and-narrow-finishes-eg41oe67b4ng), [Wikipedia](https://en.wikipedia.org/wiki/2025_Unrivaled_season).

## Run it again

```bash
cd pipelines && uv run python -m nba.one_on_one   # player ratings, from ESPN
cd ../packages/gameto11-engine
WRITE_REAL_GAMES=1 pnpm exec vitest run src/real-games.test.ts
```
