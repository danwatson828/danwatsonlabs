# Re-signing your own free agents (2023 CBA)

How much a team can pay to keep its own free agent, for how long, and what he counts against the cap until he signs. The engine is `resignOwnFreeAgent` and `capHold` in `packages/cba-rules/src/bird.ts`, tested in `bird.test.ts`. Spec: [PRD](../prd/nba-trade-machine.md).

**Read 2026-12-05** in the official PDF (same file and hash as [trade-rules](trade-rules.md)): Art. I (t), (yy); Art. VII §4(d)(1)–(8), §6(b)(1)–(3), §5(a)(1)–(2); Art. IX §1.

## Who has which rights

| Rights     | CBA term                            | Roughly                                                                               |
| ---------- | ----------------------------------- | ------------------------------------------------------------------------------------- |
| Bird       | Qualifying Veteran Free Agent       | Played the last 3 seasons with the team, changing teams only by trade or waiver claim |
| Early Bird | Early Qualifying Veteran Free Agent | The same, for 2 seasons                                                               |
| Non-Bird   | Non-Qualifying Veteran Free Agent   | Anyone else                                                                           |

## Rules

| #   | Rule                                                                                                                                                   | Source                    | Test example                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- | ------------------------------------------------- |
| B1  | Bird: up to his max, even over the cap. 8% raises, up to five seasons.                                                                                 | §6(b)(1); §5(a)(2); IX §1 | 8 YOS, $10M prior: up to $49,488,300              |
| B2  | Non-Bird: the greater of 120% of last salary or 120% of his minimum. 5% raises, up to four seasons.                                                    | §6(b)(2); §5(a)(1)        | $8M prior: up to $9.6M                            |
| B3  | Early Bird: the greater of 175% of last salary or 105% of last season's average salary. At least two seasons, 8% raises, up to four.                   | §6(b)(3)(i); §5(a)(2)     | $5M prior, $12M average: up to $12.6M             |
| B4  | None above his max.                                                                                                                                    | Art. II §7                | Early Bird at $30M prior: $41,240,250, not $52.5M |
| B5  | Cap hold, Bird: 150% of last salary if it was at least the Estimated Average Player Salary, 190% if less. After a rookie deal's 4th year: 250% / 300%. | §4(d)(1)(i)–(ii)          | $20M prior, $12M average: $30M                    |
| B6  | Cap hold, Early Bird 130%, Non-Bird 120%.                                                                                                              | §4(d)(2)–(3)              | $10M prior: $13M / $12M                           |
| B7  | No cap hold above his max.                                                                                                                             | §4(d)(5)                  | 10+ YOS at $45M prior: $57,736,350                |

## Not modeled yet

1. **Average salaries.** The Average Player Salary (Early Bird) and Estimated Average Player Salary (cap holds) are inputs; the league's figures aren't loaded.
2. **Non-Bird with a qualifying offer** (§6(b)(2)(iii)): a restricted free agent can be re-signed at his QO amount.
3. **Minimum-salary players' cap holds** (§4(d)(4)) and the rookie-scale limit (§4(d)(6)).
4. **Bonuses.** All amounts are base salary.
5. **Extensions, renegotiations, qualifying offers and offer sheets** (Art. VII §7, Art. XI): the rest of this doc's area.
