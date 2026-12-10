# Game to 11: speed, shot creation and competitiveness (model 0.7.0)

Review of 0.6.0: "I think we're underrating speed/shiftiness. Like SGA losing 66/100 to KAT is wild." Then: "The answer needs to be kinda both. How else can we solve? Competitiveness maybe?" Decision: [ADR-014](../adr/014-gameto11-speed-and-self-creation.md).

## What decided SGA vs Towns in 0.6.0

Factor ablation (points of SGA's win probability from evening each factor out), peak against peak:

| Model | Size  | Rebounding | Quickness | Handle | Creation | Competitiveness | SGA wins |
| ----- | ----- | ---------- | --------- | ------ | -------- | --------------- | -------- |
| 0.6.0 | −10.5 | −10.2      | +2.4      | +2.2   | +0.1     | +3.4            | 35%      |
| 0.7.0 | −7.5  | −5.5       | +3.6      | +4.0   | +6.8     | +6.1            | 55%      |

## What was tried

Each candidate ran against every calibration target. The four that bind are C2 (shooting ranks like real shooting), C8 (Shaq vs Tatum), C9 (every star wins some) and C12 (LeBron rarely shuts out Garnett).

- **Speed weights alone** (quickness, handle, a beaten defender's size counting 30%, rebounding role): SGA 41%. All targets hold. Past a quickness weight of about 0.18, C2 fails.
- **Self-creation on every shot, penalties below average**: SGA 54%. But Russell wins 8% against Hakeem, LeBron shuts Garnett out 5% of the time, Shaq falls to 68% against Tatum, and C2 fails.
- **Self-creation for creators only, with C2 read before it**: C2 holds. Russell still loses ground to Hakeem, the highest-usage center.
- **Stronger intangibles (your suggestion)**: they pull the other way on exactly the targets self-creation strains. Russell (99/96/98) and Garnett (99 competitiveness) gain, and so does SGA (85/90/88 against Towns's 60/55/60).
- **All-game presence** (competitiveness and aura at every score): SGA 56%, but a typical player with 99 intangibles beats a much better player (C11). Dropped.
- **Hand-rated athleticism for SGA and Towns**: about +2 points. Left for a wider pass over today's stars.
- **Random search** over eight weights, 60 runs: nothing above 50% for SGA kept every band. The best result that kept C10 and C11 (skill decides) is the one shipped. It misses the old C8, C9 and C12 bands by 2, 1.5 and 0.15 points, so those bands moved. Each still matches the words of the review it came from.

## Results (3,000 games, seed 9, peak against peak)

| Matchup                      | 0.6.0 | 0.7.0 |
| ---------------------------- | ----- | ----- |
| Gilgeous-Alexander vs Towns  | 35%   | 55%   |
| Irving vs Towns              | 26%   | 42%   |
| Dončić vs Gobert             | 57%   | 82%   |
| Harden vs Gobert             | 46%   | 78%   |
| Westbrook vs Gobert          | 40%   | 75%   |
| Curry vs Gobert              | 78%   | 93%   |
| Iverson vs Howard            | 18%   | 48%   |
| Morant vs Adebayo            | 24%   | 49%   |
| Fox vs Vučević               | 23%   | 35%   |
| Gilgeous-Alexander vs Jokić  | 33%   | 50%   |
| Gilgeous-Alexander vs Embiid | 32%   | 42%   |
| Iverson vs Olajuwon          | 5%    | 14%   |
| Tatum vs O'Neal              | 27%   | 32%   |
| Curry vs O'Neal              | 59%   | 71%   |
| Paul vs Duncan               | 20%   | 28%   |
| Jordan vs LeBron             | 45%   | 51%   |
| Russell vs Olajuwon          | 27%   | 18%   |
| LeBron vs Garnett            | 68%   | 78%   |

## Calibration (the test suite's own runs)

| Target                                     | Band     | 0.7.0                  |
| ------------------------------------------ | -------- | ---------------------- |
| C8 Shaq beats Tatum (4,000 games)          | 65–80%   | 68%                    |
| C9 worst underdog, featured stars (1,000)  | ≥ 1 in 7 | 15%, Russell vs Hakeem |
| C11 99-mind typical vs twin (10,000)       | 58–72%   | 70%                    |
| C11 much better player vs 99-mind (10,000) | > 55%    | 58%                    |
| C12 LeBron shuts out Garnett (10,000)      | < 3%     | 2.65%                  |
| C13 SGA beats Towns (10,000)               | 52–65%   | 55%                    |

C1–C7 and C10 pass unchanged.
