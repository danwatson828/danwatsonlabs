# A team's summer, added up (2023 CBA)

What a team can do between seasons: who it can sign, in what order, and where its payroll ends up. The engine is `summerPlan` in `packages/cba-rules/src/summer.ts`, tested in `summer.test.ts`. The app page is `/team/<code>/summer`. It reuses [cap holds and Bird rights](free-agency-and-extensions.md), [exceptions](exceptions.md) and [the rookie scale](rookies-and-draft.md).

**Read 2027-01-01** in [the HTML transcription](https://atlhawksfanatic.github.io/NBA-CBA/basketball-related-income-salary-cap-minimum-team-salary-tax-level-apron-levels-and-designated-share-arrangement.html): Art. VII §2(e)(1), §4(a), §4(d)–(g). Not rechecked against the official PDF.

| #   | Rule                                                                                                                                        | Source                   | Test example                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------- |
| U1  | Under 12 players, each empty spot adds a rookie minimum to Team Salary. Held free agents and unsigned first-rounders count toward the 12.   | §4(f)(1)–(2)             | 8 contracts: 4 spots charged. Add a hold and a pick: 2                    |
| U2  | A free agent counts at his hold until he signs or is renounced. Renounced, he counts nothing.                                               | §4(d), §4(g)             | $20M Bird player: $30M held, $0 let go                                    |
| U3  | A minimum player's hold is only what his team pays. That's read here as the two-year minimum, the most a team is charged.                   | §4(d)(4)–(5)             | 9 years in, on the minimum: the two-year figure                           |
| U4  | Apron Team Salary leaves out holds, empty-spot charges and unsigned picks' holds, and adds their required tenders.                          | §2(e)(1)                 | A held $20M player isn't in payroll                                       |
| U5  | Outside free agents go first, into room or exceptions. Bird re-signings go last, since they may pass the cap.                               | §6(b)(1), §6(d)–(g), (i) | $45M star into room, then a $10M player re-signs at $40M on a $19M hold   |
| U6  | Once a team signs into cap room, only the room mid-level and minimums are left.                                                             | §6(n)(1)–(2)             | $54.9M into room, $9M on the room mid-level, then a $5M offer doesn't fit |
| U7  | A hard cap lasts all season, so later re-signings count against it from the start.                                                          | §2(e)(2)(i), §2(e)(4)    | A mid-level signing fails if the re-signings would pass the first apron   |
| U8  | Pay above a player's Bird limit needs room or an exception. His hold is given up first.                                                     | §6(b), §4(g)             | $12M for a Non-Bird player on $5M: the mid-level                          |
| U9  | In a new deal's second season, pay rises at most 8% of the first with Bird or Early Bird rights, 5% otherwise. `summerAfter` uses the most. | §5(a)(1)–(2)             | $20M with Bird rights: $21.6M. Into room: $21M                            |
| U10 | Trades come before signings. A trade needs both teams to match, and one that doesn't changes nothing.                                       | §6(j)(1)                 | $15M for $30M: neither roster moves                                       |
| U11 | Room for a trade is measured with cap holds and empty spots counted. Under the cap by less than its exceptions, a team matches as if over.  | §4(d), §4(f), §6(n)(1)   | A $20M player fits once a held $45M free agent is let go                  |
| U12 | Taking back more salary than it sends hard-caps a team over the cap at the first apron, re-signings to come included.                       | §2(e)(4) row E           | $15M for $20M works, but not with a $40M re-signing on top                |
| U13 | Room used in a trade leaves only the room mid-level and minimums to sign with.                                                              | §6(n)(1)–(2)             | $40M taken into room: no mid-level                                        |

The rookie and minimum scales for a season the league hasn't set grow with the projected cap, as they do in each published year.

## Estimates the page makes

1. **Average salary.** Holds turn on last season's Estimated Average Player Salary, which the league seldom publishes. The page grows [Hoops Rumors' $13.87M for 2025-26](https://www.hoopsrumors.com/hoops-rumors-glossary) with the cap.
2. **Time with the team.** Counted from seasons in a row with the team in the box scores. A trade carries Bird rights over, so this can be short for a traded player. The reader can change it.
3. **Draft picks** use the forecast's average slot, for first-rounders the team is more likely than not to make. They count in payroll at 120% of scale, what nearly every pick signs for.
4. **The season after** takes new deals to run two seasons or longer, and minimum deals one. Options go the way they look today. It leaves out that summer's draft picks and cap holds.
5. **Wins** compare the top eight players with the same team if everyone came back. A spot nobody better fills counts as a player on the minimum. The season after counts only players each plan has signed for it, so what the room could buy is on top.
6. **Trade partners** start from their own day one: every free agent held, options the way they look today. A team that lets its free agents go would have more room than this shows.

## Not modeled

Draft picks in trades (the Stepien rule and pick value are on the trade page), trade dates and no-trade clauses, a minimum player coming in on the minimum exception, sign-and-trades, qualifying offers in Apron Team Salary, two-way players' holds, §4(d)(6) (the limit on a rookie whose option was declined), the Disabled Player Exception, bonuses, and choosing to give up exceptions in order to use a small amount of room.
