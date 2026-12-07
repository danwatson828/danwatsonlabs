# Scenarios: a team's payroll after a set of moves (2023 CBA)

What a set of moves does to a team's salary in each season, compared with standing pat. The engine is `packages/cba-rules/src/scenario.ts` (import `@dwl/cba-rules/scenario`), tested in `scenario.test.ts`. Plan: [front-office workflows](../prd/front-office-workflows.md), step 7. Map: [README](README.md).

**Read 2026-12-07** in the official PDF (same file and hash as [trade-rules](trade-rules.md)): Art. VII §4(a)(1)(i); Art. XII §1–2 (option clauses, headings only).

This engine does the arithmetic. Whether a move is allowed is checked elsewhere: trades by `checkTrade`, signings by `signingOptions` and `checkContract`, stretches by `stretchWaived`.

## Rules

| #   | Rule                                                                                                                                                                 | Source                                             | Test example                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| SC1 | **Waive:** every guaranteed season and player-option season still counts, in the season it was due. Team-option and non-guaranteed seasons drop.                     | Art. VII §4(a)(1)(i); [S5](waivers-and-stretch.md) | $20M guaranteed + $22M player option + $24M team option, waived: $20M and $22M stay as dead money, $24M goes |
| SC2 | **Waive and stretch:** the same seasons are spread by the stretch rules (S1–S4), starting in the season he's waived. If the stretch isn't allowed, he counts as SC1. | §4(a)(1)(i); §7(d)(6)                              | $30M × 2 guaranteed, stretched in the offseason: $12M a year for 5 years                                     |
| SC3 | **Trade:** outgoing contracts leave every season they cover; incoming contracts arrive with theirs.                                                                  | Art. VII §8 (legality: `checkTrade`)               | Trade away $30M through 2027-28 for $25M through 2028-29: −$5M, −$5M, +$25M                                  |
| SC4 | **Sign:** a new contract adds its salary each season. Later seasons rise by a set share of the first season's salary.                                                | Art. VII §5(a) (limits: `checkContract`)           | $10M, 3 seasons, 5% raises: $10M, $10.5M, $11M                                                               |
| SC5 | **Decline an option:** a declined option season, and every season after it, comes off.                                                                               | Art. XII §1–2                                      | Team option in 2027-28 declined: only 2026-27 stays                                                          |
| SC6 | **Compare:** for each season, payroll before and after, the change, and where each sits against that season's lines (T7).                                            | as T1, T3, T6                                      | Standing pat $210M, after a $15M salary dump $195M: from over the tax to under it                            |

## Not modeled

1. **Cap holds.** Free agents' holds and draft picks' holds aren't added, so later seasons look emptier than a team's real books.
2. **Partial seasons.** A move counts for the full season. In practice a mid-season move splits that season's salary by days on the roster.
3. **Set-off.** A waived player who signs elsewhere reduces what the old team owes. Not counted.
4. **Trade kickers.** Bonuses paid on a trade aren't added to the incoming salary.
