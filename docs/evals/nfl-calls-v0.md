# Are the best and worst calls real?

Two ranked lists of fourth downs, extra points and two-point choices, 1999 to 2025, on `/games/calls`. Code: `pipelines/nfl/calls.py`. All numbers: [`nfl-calls.json`](nfl-calls.json). Run 2026-12-30. Season 2026 is sealed and isn't in here.

## Answer

- **The top plays are real decisions.** We read the play-by-play for the top 25 of each list. Every choice, clock and outcome matched, and none was a recording error.
- **The lists hold up as a group.** After the 100 costliest calls, teams won 47% of the time. The model said 44%, and chance alone allows 8 points either way.
- **The order at the very top is rough.** 20 of the 25 costliest and 15 of the 25 smartest came in the last five minutes of one-score games, where the [ranges are widest](nfl-range-coverage-v0.md).

## How a call is ranked

By points of win probability against the best **other** option, from models that never saw that game. How the play turned out is never used. The page shows it on its own line.

| Left out                                              | Clear calls |
| ----------------------------------------------------- | ----------: |
| Overtime                                              |         324 |
| Botched snaps, where the choice isn't certain         |         141 |
| A gap under 3 points                                  |      35,758 |
| The best call, but half the league would have made it |       8,525 |
| **Listed: 4,119 costly and 710 smart, of 49,577**     |             |

Close calls aren't in the 49,577. Overtime calls can be clear [once the next score wins](nfl-overtime-v0.md), since 2026-12-30, but the lists still leave overtime out. The last 2:15 of one-score games is never clear, because the model's answers [still jump there](nfl-win-probability-v0.md#known-limits).

**One rule was added after a first look.** Ranked on the gap alone, the smartest list was full of choices nobody would argue about, such as punting on 4th and 31. So a smart call must also be one that fewer than half the league would have made in that spot that season. The costliest list has no such rule, and shows the share instead: 89% of the league would have made the costliest call too.

## Do teams win as often as the model said?

If a list were mostly the model's mistakes, teams would do better after "costly" calls, or worse after "smart" ones, than it said.

| List      | Calls | Said | Won | Chance alone (90%) |
| --------- | ----: | ---: | --: | -----------------: |
| Costliest |    25 |  48% | 44% |                ±16 |
| Costliest |   100 |  44% | 47% |                 ±8 |
| Costliest |   300 |  43% | 46% |                 ±4 |
| Every one | 4,119 |  43% | 43% |                 ±1 |
| Smartest  |    25 |  50% | 60% |                ±16 |
| Smartest  |   100 |  48% | 55% |                 ±8 |
| Smartest  |   300 |  50% | 53% |                 ±4 |

All within chance. This checks what the model said about the option chosen. It can't check the one that wasn't.

## What to know before quoting one

- **Picking the biggest gaps picks some of the model's biggest misses.** Quote the range, not only the number.
- **The costliest call, a 2002 CHI punt with a 1-point lead,** rests on ATL having no timeouts left: one yard nearly ends the game. Its range is 15 to 34 points.
- **Weather, injuries and the play call aren't in the model.**
- **Each range is for that gap,** from the refits that missed the game plus the tested margin, the same way the clear label is decided.

Run it again after rebuilding the coach and past-game files: `uv run python -m nfl.calls`. The ranges and league shares need the working files `nfl.coaches value` leaves in the raw folder. It stops if they don't match the committed games, and a test fails if the lists are out of date.
