# Game to 11: how much height counts (model 0.8.0)

Review of 0.7.0: "We're giving too much weight to height I think." Decision: [ADR-015](../adr/015-gameto11-height.md).

## Height alone

Today's average guard's and center's bodies (6'5" and 6'10", the usual opponents in the export) with the same athleticism and skills, 10,000 games (C14):

| Model | Guard wins |
| ----- | ---------- |
| 0.7.0 | 33%        |
| 0.8.0 | 38%        |

With each position's real average athleticism too (the center slower, with a weaker handle, stronger and bouncier): 43% → 49%.

## One possession, guard isolating

Points per possession (2s and 3s, before rebounds), against an average-rated defender with a guard's body and one with a center's:

| Model | Average guard vs guard | vs center | Ratio |
| ----- | ---------------------- | --------- | ----- |
| 0.7.0 | 0.842                  | 0.770     | 0.91  |
| 0.8.0 | 0.842                  | 0.782     | 0.93  |

Real switch data puts this near 1: Gobert, the best switching big, allows about 0.98 points per isolation ([theScore](https://www.thescore.com/nba/news/3195631)). C2 and C4 stop the model short of that.

## Each channel, one at a time (0.7.0, weight set to 0)

| Channel off         | Height alone | SGA vs Towns | Shaq vs Tatum |
| ------------------- | ------------ | ------------ | ------------- |
| None                | 33%          | 55%          | 68%           |
| Reach in separation | 35%          | 58%          | 66%           |
| Blocks              | 35%          | 59%          | 64%           |
| Leap at the rim     | 36%          | 58%          | 66%           |
| Size in post-ups    | 35%          | 58%          | 65%           |
| Reach on jumpers    | 36%          | 58%          | 67%           |
| Leap on rebounds    | 38%          | 61%          | 64%           |

Variants that failed: reach in separation at 0.015–0.02 (C2 at 0.648–0.650, needs 0.65); rim finishing, blocks and rebounds all measured from the whole league (C2 0.646, C8 0.645); blocks measured from the whole league (C4: simulated blocks rise with height at 35% of the real rate).

## Matchups (3,000 games, seed 9, peak against peak)

| Matchup                      | 0.7.0 | 0.8.0 |
| ---------------------------- | ----- | ----- |
| Gilgeous-Alexander vs Towns  | 55%   | 59%   |
| Irving vs Towns              | 42%   | 46%   |
| Dončić vs Gobert             | 82%   | 84%   |
| Iverson vs Howard            | 48%   | 53%   |
| Morant vs Adebayo            | 49%   | 52%   |
| Fox vs Vučević               | 35%   | 38%   |
| Gilgeous-Alexander vs Jokić  | 50%   | 53%   |
| Gilgeous-Alexander vs Embiid | 42%   | 44%   |
| Iverson vs Olajuwon          | 14%   | 15%   |
| Tatum vs O'Neal              | 32%   | 33%   |
| Curry vs O'Neal              | 71%   | 74%   |
| Paul vs Duncan               | 28%   | 29%   |
| Jordan vs LeBron             | 51%   | 52%   |
| Jordan vs Olajuwon           | 43%   | 46%   |
| Bryant vs Duncan             | 56%   | 59%   |
| Russell vs Olajuwon          | 18%   | 17%   |
| LeBron vs Garnett            | 78%   | 77%   |
| Magic vs Kareem              | 31%   | 35%   |

## Calibration

All targets pass: C1–C14. C8 Shaq beats Tatum 68% (65–80%). C13 SGA beats Towns 58% (52–65%).

## Follow-up: LeBron vs Garnett

Review: "Does LeBron beating KG 77% of the time feel right? ... What are we missing?" Peak against peak, 10,000 games, seed 12. Each step adds to the one before:

| Change                                                              | LeBron wins | LeBron 11-0 |
| ------------------------------------------------------------------- | ----------- | ----------- |
| None (0.8.0 as first proposed)                                      | 77.0%       | 2.54%       |
| Garnett's usual opponent a forward's body, not a guard's            | 74.1%       | 2.24%       |
| + his 12 All-Defensive teams and DPOY                               | 73.6%       | 2.03%       |
| + scouted athletic ratings (first step 70, lateral 75, vertical 75) | 71.8%       | 1.80%       |
| + elbow turnaround as his signature move                            | 71.3%       | 1.77%       |
| + clutch 70 (was 50)                                                | 68.8%       | 1.77%       |
| Shipped: all of it, through the export (a center's body)            | 64.9%       | 1.45%       |

What still favors LeBron after the fixes, from the factor ablation: shot creation (+7.5 points), signature moves (+4.4) and handle (+3.5). Garnett leads on rebounding (−4.6) and size (−2.9).

Other matchups after the fixes: Duncan beats Garnett 46%, Garnett beats Nowitzki 50%, Jordan beats Garnett 63%, Garnett beats Olajuwon 34%, Iverson beats Mutombo 80%.

C2 across all players: 0.652 → 0.646 (bar now 0.64); featured 0.789 → 0.804.
