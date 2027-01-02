# Signing exceptions for 2026-27 (2023 CBA)

How a team can sign a free agent: with cap room, or with one of the exceptions to the cap. The engine is `signingOptions` in `packages/cba-rules/src/signing.ts`, and its tests are in `signing.test.ts`. Spec: [PRD](../prd/nba-trade-machine.md). Figures: [README](README.md).

**Read 2026-12-05** in the official PDF (same file and hash as [trade-rules](trade-rules.md)): Art. VII §6 opening sentence, §6(d), (e), (f), (g), (i) and (n)(1)–(2), plus the §2(e)(4) table rows A, B and K.

## Amounts

| Exception                       | Rule                               | 2026-27      | Published?                                |
| ------------------------------- | ---------------------------------- | ------------ | ----------------------------------------- |
| Non-taxpayer mid-level (NT-MLE) | 9.12% of the cap, §6(e)(1)         | $15,044,443  | Yes: $15.044M (test checks to the $1,000) |
| Taxpayer mid-level (T-MLE)      | $5M × cap ÷ 2023-24 cap, §6(f)(1)  | $6,063,806   | Yes: $6.064M                              |
| Room mid-level                  | 5.678% of the cap, §6(g)(1)        | $9,366,486   | Yes: $9.366M                              |
| Bi-annual (BAE)                 | 3.32% of the cap, §6(d)(1)         | $5,476,705   | **Derived**; not found in the release     |
| Minimum                         | The player's minimum salary, §6(i) | By the scale | Scale not loaded yet                      |

## Rules

| #   | Rule                                                                                                                                                                                   | Source                   | Test example                                                                                      |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------- |
| X1  | A team may go over the cap only through an exception. Cap room = cap − Team Salary.                                                                                                    | §6, opening sentence     | $120M payroll: $44,961,000 of room; a $30M, 4-year offer fits                                     |
| X2  | The NT-MLE, BAE, T-MLE (and TPEs, DPE) are usable only at or over the cap, or under it **by less than** the team's exceptions.                                                         | §6(n)(1)                 | $160M payroll is $4.96M under, less than NT-MLE + BAE, so it keeps the NT-MLE and has no room MLE |
| X3  | NT-MLE: up to 9.12% of the cap in first-year salary, contracts up to 4 seasons. Using it hard-caps the team at the first apron.                                                        | §6(e)(1)–(2); §2(e)(4) B | $180M payroll signs at $10M for 3 years: fits, hard cap first apron                               |
| X4  | BAE: up to 3.32% of the cap, up to 2 seasons, never two seasons running. Hard cap at the first apron.                                                                                  | §6(d)(1)–(3); §2(e)(4) A | Used last season: unavailable                                                                     |
| X5  | T-MLE: up to $5M × cap growth, up to 2 seasons, for a team above the first apron after signing. Hard cap at the second apron.                                                          | §6(f)(1); §2(e)(4) K     | $212M payroll signs at $5M for 2 years: fits, hard cap second apron                               |
| X6  | Room MLE: up to 5.678% of the cap, up to 3 seasons, for a team under the cap that can't use the other MLEs or BAE. It rules them out for the rest of the season, and they rule it out. | §6(g)(1)–(3)             | $120M payroll: available, 3 seasons max                                                           |
| X7  | Minimum exception: the player's minimum salary, no bonuses, up to 2 seasons.                                                                                                           | §6(i)                    | A minimum signing still can't cross a hard cap                                                    |
| X8  | A hard cap from earlier moves still binds: Apron Team Salary after the signing can't pass it.                                                                                          | §2(e)(2)(i)              | Hard-capped at the second apron at $221M: a $1.3M minimum signing fails                           |

## Not modeled yet

1. **Cap holds and renouncing** (§4). Room is computed from Team Salary as given, so a team with big cap holds looks roomier than it is. [summer.md](summer.md) adds them in.
2. **Disabled Player Exception** (§6(c)) and **TPE signings** (§6(j)).
3. **Bird rights** for re-signing a team's own free agents (§6(b)). That comes with `free-agency-and-extensions.md`.
4. **Max salary** limits on room signings (Art. II §7).
5. **§6(f)(5)**: a small NT-MLE signing (≤ 2 seasons, ≤ T-MLE amount) can be treated as the T-MLE if the team goes over the first apron. The engine offers the T-MLE directly in that case, so the answer matches; the bookkeeping isn't modeled.
6. **Partial use across exceptions**: §6(n)(1) sums the team's exceptions, but the engine counts only the NT-MLE and BAE, not open TPEs or a DPE.
7. Whether the minimum exception has any apron restriction beyond the hard cap. None was found in §2(e)(4), but the minimum scale isn't loaded.
