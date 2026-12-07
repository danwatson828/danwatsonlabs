# Trade window v0: first read on real contracts (2026-12-07)

Model: `packages/player-model/src/window.ts`. A player's trade value at the start of a season is the surplus, what he's worth minus what he's paid, left on his contract from that season on. The peak is the season where that sum is largest.

Inputs:

- **Worth:** the next-season projection aged a year at a time, turned into salary by the market fit, with later seasons grown 6.6% a year with the cap.
- **Contract seasons:** from `contract_years.json`.
- **Options:** a player option counts only if it costs the team, and a team option or non-guaranteed year only if it helps.

## Results

380 players with a projection and contract years, matched by name.

| Verdict                        | Players | Reads as                                            |
| ------------------------------ | ------- | --------------------------------------------------- |
| Now                            | 180     | Value only falls from here                          |
| Later                          | 13      | Value builds before it falls                        |
| Negative (no surplus anywhere) | 187     | A salary to move; the "peak" is when it costs least |

- **Biggest value now:** Victor Wembanyama ($89M of surplus left), Cooper Flagg ($87M), Kon Knueppel ($72M).
- **Biggest "later":** Jalen Duren ($10M now, $16M in 2027-28) and Jabari Smith Jr. ($16M now, $18M in 2027-28).
- **Hardest to move:** Donovan Mitchell (−$86M now, −$24M by 2030-31), De'Aaron Fox, Jaylen Brown and Paul George.

## Read with care

- **"Now" dominates by construction.** The sum runs over fewer seasons each year, so unless a player is improving or his pay drops, the surplus left shrinks. The useful signals are the "later" cases and how fast the "now" value falls.
- **About half the league is negative.** The market line is fitted through everyone's pay, so surplus averages near zero. Long deals for players past their peak make up most of the negative side, and rookie deals most of the positive.
- **No discounting and no fit.** A dollar of surplus in 2030-31 counts the same as one now. Role, health and a partner's needs aren't modeled.
- **One read, no backtest.** We don't have past trades to test against yet.
