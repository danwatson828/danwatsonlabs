# Are the best and worst calls real?

Two ranked lists of fourth downs, extra points and two-point choices, 1999 to 2025, on `/games/calls`. Code: `pipelines/nfl/calls.py`. All numbers: [`nfl-calls.json`](nfl-calls.json). Run 2026-12-31. Season 2026 is sealed and isn't in here.

## Answer

- **The top plays are real decisions.** We read the play-by-play for the top 25 of each list. Every choice, clock and outcome matched, and none was a recording error.
- **The lists hold up as a group.** After the 100 costliest calls, teams won 48% of the time. The model said 43%, and chance alone allows 8 points either way.
- **The order at the very top is rough.** 23 of the 25 costliest and 19 of the 25 smartest came in the last five minutes of one-score games, where the [ranges are widest](nfl-range-coverage-v0.md).

## How a call is ranked

By points of win probability against the best **other** option, from models that never saw that game. How the play turned out is never used. The page shows it on its own line.

| Left out                                              | Clear calls |
| ----------------------------------------------------- | ----------: |
| Overtime                                              |         324 |
| Botched snaps, where the choice isn't certain         |         142 |
| A gap under 3 points                                  |      35,765 |
| The best call, but half the league would have made it |       9,367 |
| **Listed: 4,150 costly and 725 smart, of 50,473**     |             |

Close calls aren't in the 50,473. Overtime calls can be clear [once the next score wins](nfl-overtime-v0.md), since 2026-12-30, but the lists still leave overtime out. Most calls in the last 2:15 of one-score games are never clear. Since 2026-12-31, fourth downs with 1:30 or less left can be, for a team that's tied, ahead or down 1 to 3 ([why](nfl-late-final-v0.md)). That brought 17 new calls into the two top 25s, and we read those too.

**One rule was added after a first look.** Ranked on the gap alone, the smartest list was full of choices nobody would argue about, such as punting on 4th and 31. So a smart call must also be one that fewer than half the league would have made in that spot that season. The costliest list has no such rule, and shows the share instead: 89% of the league would have made the second costliest call too.

## Do teams win as often as the model said?

If a list were mostly the model's mistakes, teams would do better after "costly" calls, or worse after "smart" ones, than it said.

| List      | Calls | Said | Won | Chance alone (90%) |
| --------- | ----: | ---: | --: | -----------------: |
| Costliest |    25 |  42% | 52% |                ±15 |
| Costliest |   100 |  43% | 48% |                 ±8 |
| Costliest |   300 |  43% | 46% |                 ±4 |
| Every one | 4,150 |  43% | 43% |                 ±1 |
| Smartest  |    25 |  52% | 60% |                ±15 |
| Smartest  |   100 |  50% | 57% |                 ±8 |
| Smartest  |   300 |  50% | 53% |                 ±4 |

All within chance. This checks what the model said about the option chosen. It can't check the one that wasn't.

## What to know before quoting one

- **Picking the biggest gaps picks some of the model's biggest misses.** Quote the range, not only the number.
- **The costliest call came with 8 seconds left.** In 2010 CAR, down 2 at the NO 44, threw deep on 4th and 16 instead of trying a 61-yard field goal. The model gives that kick a much better chance than a last heave. Its range is 10 to 37 points, the widest kind there is.
- **Several late calls rest on very long field goals.** Kicks from 57 yards and up are rare, so the model knows them least.
- **Weather, injuries and the play call aren't in the model.**
- **Each range is for that gap,** from the refits that missed the game plus the tested margin, the same way the clear label is decided.

Run it again after rebuilding the coach and past-game files: `uv run python -m nfl.calls`. The ranges and league shares need the working files `nfl.coaches value` leaves in the raw folder. It stops if they don't match the committed games, and a test fails if the lists are out of date.
