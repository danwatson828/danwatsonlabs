# Contract limits for 2026-27 (2023 CBA)

What a single contract may look like: the most and least a player can be paid in the first season, how much the salary can rise each year, and how many seasons it can run. The engine is `checkContract`, `maxSalary` and `minimumSalary` in `packages/cba-rules/src/contracts.ts`, tested in `contracts.test.ts`. Spec: [PRD](../prd/nba-trade-machine.md).

**Read 2026-12-05** in the official PDF (same file and hash as [trade-rules](trade-rules.md)): Art. I definitions (t), (jj), (yy); Art. II §6(a) and §7(a); Art. VII §5(a)(1)–(2); Art. IX §1; Exhibit C.

## Amounts for 2026-27 (cap $164,961,000)

| What                          | Rule                                                  | 2026-27     | Check                         |
| ----------------------------- | ----------------------------------------------------- | ----------- | ----------------------------- |
| Max, 0–6 Years of Service     | 25% of the cap, Art. II §7(a)(i)                      | $41,240,250 | Arithmetic                    |
| Max, 7–9 Years of Service     | 30% of the cap, §7(a)(ii)                             | $49,488,300 | Arithmetic                    |
| Max, 10+ Years of Service     | 35% of the cap, §7(a)(iii)                            | $57,736,350 | Arithmetic                    |
| Minimum, 0 Years of Service   | Exhibit C $1,017,781 × cap growth since 2022-23, (jj) | $1,357,763  | Matches public 2026-27 tables |
| Minimum, 10+ Years of Service | Exhibit C $2,905,851 × cap growth                     | $3,876,529  | Matches public 2026-27 tables |

The minimum scale grows each year by the cap's percentage increase (Art. I (jj)). Compounded, that's the Exhibit C amount × 2026-27 cap ÷ 2022-23 cap ($123,655,000).

## Rules

| #   | Rule                                                                                                                                                                                      | Source                     | Test example                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------- |
| C1  | First-season max: 25% of the cap under 7 Years of Service, 30% at 7–9, 35% at 10+. Or 105% of the last season of his prior contract, if that's more.                                      | Art. II §7(a)(i)–(iii)     | 5 YOS, prior salary $45M: max is $47.25M, not $41.24M                     |
| C2  | Higher max from his own team: a 5th-year eligible player who meets the Higher Max Criteria can get 30%; an 8–9 YOS Designated Veteran can get 35%. The engine takes eligibility as input. | §7(a)(i), §7(a)(ii)        | 4 YOS rookie extension, criteria met: $49,488,300                         |
| C3  | First-season salary can't be below the minimum for his Years of Service.                                                                                                                  | Art. II §6(a); Exh. C      | 3 YOS at $1.5M: below the $2,537,526 minimum                              |
| C4  | Each later season may rise or fall by at most 5% of the first-season salary.                                                                                                              | Art. VII §5(a)(1)          | $10M, $10.5M, $11M: legal. $10M, $10.6M: not                              |
| C5  | Re-signing with his prior team as a Qualifying or Early Qualifying Veteran Free Agent (Bird or Early Bird): 8% instead of 5%.                                                             | §5(a)(2); Art. I (t), (yy) | Bird re-signing: $20M, $21.6M, $23.2M legal                               |
| C6  | Up to four seasons. Five when a Qualifying Veteran Free Agent re-signs with his prior team. Option years count.                                                                           | Art. IX §1                 | Five seasons with a new team: not allowed. With full Bird rights: allowed |

## Not modeled yet

1. **Exception signings with Bird rights.** §5(a)(2) sends contracts signed with the bi-annual, MLEs or a TPE back to the 5% rule even for a Bird player. The engine uses 8% whenever Bird status is given.
2. **Incentives and bonuses** (Unlikely Bonuses count toward the max; §5(a)(1)(ii) raise limits on bonuses). Salaries are taken as base salary only.
3. **Minimums after the first season.** Exhibit C has a column per contract year; the engine checks only the first.
4. **Extensions and renegotiations** (§7(b)–(c), Art. VII §5(a)(3)–(4), Art. IX §1(b)–(d)). Rookie-scale and veteran extensions have their own raise and length rules. That's `free-agency-and-extensions.md`.
5. **One-year veteran minimum cap charge.** The league reimburses part of it and the cap counts it at the 2-YOS amount. Section not yet cited.
6. **Rookie scale** (Art. VIII), two-way, 10-day and rest-of-season contracts.
