# Rookie scale for first-round picks (2023 CBA)

What a first-round pick is paid, and what he counts against the cap before he signs. The engine is `rookieScale`, `rookieContract` and `rookieCapHold` in `packages/cba-rules/src/rookie.ts`, tested in `rookie.test.ts`. Spec: [PRD](../prd/nba-trade-machine.md).

**Read 2026-12-05** in the official PDF (same file and hash as [trade-rules](trade-rules.md)): Art. I (hhh), (iii); Art. VIII §1(a)–(c); Art. VII §4(e)(1); Exhibit B.

## Amounts

Exhibit B lists 2022-23 amounts by pick. Each season's scale is the prior season's grown by the cap's increase (Art. I (iii)). Rounding each year to the nearest $100 reproduces the 2025 No. 1 pick's published deal to the dollar: $13,825,920 in year one, $62,730,225 over four years.

| Pick | 2026-27 scale, year 1 | At 120% (the usual signing) | Four years at 120% |
| ---- | --------------------- | --------------------------- | ------------------ |
| 1    | $12,290,000           | $14,748,000                 | $66,914,053        |
| 30   | $2,439,000            | $2,926,800                  | $15,031,531        |

## Rules

| #   | Rule                                                                                                                       | Source                | Test example                     |
| --- | -------------------------------------------------------------------------------------------------------------------------- | --------------------- | -------------------------------- |
| R1  | A rookie-scale contract is two seasons plus team options on the third and fourth.                                          | Art. VIII §1(a)       | Options: none, none, team, team  |
| R2  | The scale is set by the first season of the contract and the pick number.                                                  | Art. VIII §1(b)(i)    | 2026-27 No. 1: $12,290,000       |
| R3  | Each of years 1–3 pays 80%–120% of scale, and at least the minimum.                                                        | Art. VIII §1(c)(i)    | 79% or 121%: refused             |
| R4  | The 4th-year option is a set percentage raise over year 3, by pick (26.1% for No. 1 to 80.5% for No. 30).                  | Exhibit B             | No. 1: $16,223,040 → $20,457,253 |
| R5  | A drafted, unsigned first-rounder counts at 120% of his scale amount.                                                      | Art. VII §4(e)(1)     | No. 1: $14,748,000               |
| R6  | The qualifying offer after year 4 is a set percentage over year 4, by pick. Returned as data; the QO rules aren't modeled. | Exhibit B; Art. XI §4 | No. 1: 40%                       |

## Not modeled yet

1. **Forfeited first-round picks** shift the scale (Art. VIII §1(b)(ii)).
2. **Unsigned picks after Jan 10**: the scale amount shrinks daily (§1(b)(i)).
3. **Second-round picks and two-way contracts** (Art. VII §6(k), Art. II §11).
4. **Rookie-scale extensions** (Art. VII §7, Art. IX §1(b)).
5. **Qualifying offers and restricted free agency** (Art. XI §4–5).
6. **The minimum floor** uses its own copy of the 0-year minimum. `contracts.ts` (PR #55) has the full minimum scale; once both merge, this should use it, and both should use `cap-history.ts`.
