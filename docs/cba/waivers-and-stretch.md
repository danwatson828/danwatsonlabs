# Waivers and the stretch provision (2023 CBA)

What a waived player's salary does to the cap, and how a team can spread it out. The engine is `stretchWaived` in `packages/cba-rules/src/stretch.ts`, tested in `stretch.test.ts`. Spec: [PRD](../prd/nba-trade-machine.md).

**Read 2026-12-05** in the official PDF (same file and hash as [trade-rules](trade-rules.md)): Art. VII §7(d)(6)(i)–(iv).

## Rules

| #   | Rule                                                                                                                                                | Source             | Test example                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------- |
| S1  | Stretched July 1–Aug 31: all remaining salary, this season included, is spread evenly over 2 × the seasons left + 1.                                | §7(d)(6)(i)(B)     | $30M × 2 seasons: $12M a year for 5 years                         |
| S2  | Stretched Sept 1–June 30: this season's charge stays; the later seasons are spread over 2 × the seasons after this one + 1.                         | §7(d)(6)(i)(A)     | $20M, $21M, $22M: $20M now, then $8.6M a year for 5 years         |
| S3  | The contract must be ended before the Sept 1 preceding its final season. So a final season can be stretched only if waived July 1–Aug 31 before it. | §7(d)(6)(i)        | Final season waived in December: no stretch                       |
| S4  | No stretch if waived players would count more than 15% of this year's cap in any future year.                                                       | §7(d)(6)(iii)(A)   | $14M already on the books next year + $12M stretched: over $24.7M |
| S5  | Player option years count as seasons left.                                                                                                          | §7(d)(6)(i)(A)–(B) | Input includes them                                               |

## Not modeled yet

1. **Waiver claims and set-off.** If another team claims him, or he signs elsewhere, what the old team owes changes.
2. **Buyouts** (§7(d)(5)): an agreed reduction is spread pro rata over the remaining years before any stretch.
3. **Re-signing bans** (§7(d)(6)(iii)(B)–(C)): a team that stretches a player can't bring him back until the July 1 after his contract would have ended.
4. **The waiver procedure** (claim period and claim order): article not read yet.
5. **Rounding:** the CBA says "evenly"; the engine doesn't round.
