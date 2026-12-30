# Do the chances shown on past games hold up?

The past-games view gives each team's chance of winning before every play from 1999 to 2025. This checks those chances against who won. Every one comes from models that never saw that game. Code: `pipelines/nfl/games`. All numbers: [`nfl-past-games.json`](nfl-past-games.json). Run 2026-12-30. Season 2026 is sealed and isn't in here.

## Answer

- **Yes, overall.** On every down, teams won within about a third of a point as often as shown.
- **There is a small lean.** Teams won slightly less often than shown on kickoffs, second downs and third downs.
- **Overtime second and third downs have no number** (3,567 plays). The model doesn't cover them, and the page says so.

| Before       |   Plays | Won less often (−) or more (+) than shown, in points | Range        |
| ------------ | ------: | ---------------------------------------------------: | ------------ |
| Kickoffs     |  71,570 |                                                 −0.3 | −0.4 to −0.2 |
| First downs  | 428,315 |                                                  0.0 | −0.1 to +0.1 |
| Second downs | 322,653 |                                                 −0.2 | −0.3 to −0.1 |
| Third downs  | 208,454 |                                                 −0.2 | −0.3 to −0.1 |

Ranges are 90%, from resampling games. Overtime isn't in this table. Sorted into ten groups by chance, regulation plays are within about 1.2 points in every group.

**Weaker within an era.** Split into four eras, second and third downs miss by up to 2.4 points in the worst group (2006 to 2011).

## Where not to trust it

- **The last 2:15 of close games**, and overtime until the next score wins. The model doesn't call anything clear there, and the page carries a warning in the last 2:15.
- **The biggest decision swings mostly come from exactly those spots.** In 2008, Cincinnati's 37.6 points over Philadelphia came mainly from two late punts. So the page leads with clear calls, and the list of games is sorted by them.
- **Run and pass numbers** say what each has led to in similar spots. They aren't advice.

## Opening a play in the main tool

The main tool uses 2026 rules and kicking. A play opens there only if the tool picks the same option and every number is within 1 point of the one shown. That covers 68% of graded decisions. The rest say why not: overtime, playoffs, or an answer that would differ.
