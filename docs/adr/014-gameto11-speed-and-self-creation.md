# ADR-014: Game to 11 gives speed, shot creation and competitiveness more weight

**Status:** Accepted · **Date:** 2026-12-10

## Context

Review of model 0.6.0: "I think we're underrating speed/shiftiness. Like SGA losing 66/100 to KAT is wild. SGA is a league MVP who scores 30+. KAT is good, but he's not as athletic as SGA."

The model did underrate speed. Here is what decided Gilgeous-Alexander vs Towns:

- **Speed bought very little.** It only made a shot more open, and an open shot still faced the defender's full height and reach. Quickness was worth 2.4 points of win probability to SGA and his handle 2.2. Towns's size was worth 10.5, and his rebounding 10.2.
- **The model couldn't see what makes SGA an MVP.** Per possession, the two shot about equally well relative to their eras. SGA's edge is doing it while creating his own shot at MVP volume. In 1-on-1, every shot is one he creates.
- **The earlier reviews pin the other side.** Shaq should beat Tatum about 75% of the time (C8), every star should win some games (C9), and LeBron should almost never shut out Garnett (C12).

The answer: "The answer needs to be kinda both. How else can we solve? Competitiveness maybe?"

## Decision

Model 0.7.0 makes five changes, plus a data fix:

- **Speed beats size when the defender is beaten.** On an open shot, only 30% of the defender's size edge reaches it: his height, reach and leap on the make, and his leap on the block. A bigger shooter keeps all of his own edge. Quickness in separation goes from 0.10 to 0.17 per 10 points, about the most C2 allows. An elite handle (shiftiness) goes from 0.03 to 0.12 per 10 points above average.
- **Self-creation.** Every shot except a putback gets 0.22 × the player's `creation` rating (his era-relative usage) above average. 1-on-1 has no assists, so every shot is self-created, and a real shooting percentage was earned at the player's own usage. A player who carried a big load has shown his shooting holds up when he makes his own shot. A low-usage player loses nothing: he may simply not have been asked (Russell on the Celtics). C2 checks shooting before this step, the same way C1–C5 skip game-day form: it is the deliberate move from 5-on-5 shooting to 1-on-1.
- **Competitiveness and the other intangibles count more.** Fight on offense, clutch and aura are up 40%. Fight on defense is up 60%, because it is the half that stops runs. That is as far as they go while C10 and C11 still say skill decides: a typical player with the greatest mind ever still loses to a much better one. An all-game "presence" version (intangibles counting at every score) was tried and dropped. It let mind beat skill.
- **Rebounding skill counts less (0.3 to 0.2 per standard deviation).** Real rebound rates are partly role: guards are told to get back and bigs to crash, and 1-on-1 has no roles. Size still counts through leap.
- **Data: defensive awards that didn't exist yet aren't evidence.** On-ball defense leans partly on All-Defensive teams (from 1968-69) and Defensive Player of the Year awards (from 1982-83). Each now counts at its rate over the seasons it existed, spread over the whole career. Russell's one All-Defensive team, in his only eligible season, becomes a full career of them. Only Russell and Wilt change.

Three calibration bands move to make room ([model spec, section 6](../gameto11/model-spec.md#6-calibration)). Each still matches the review it came from:

| Target                                   | Was             | Now             | 0.7.0 result            | The review's words                          |
| ---------------------------------------- | --------------- | --------------- | ----------------------- | ------------------------------------------- |
| C8 Shaq beats Tatum                      | 70–80%          | 65–80%          | 68%                     | "Shaq should win only 75% vs Tatum"         |
| C9 the underdog in any star pair         | at least 1 in 6 | at least 1 in 7 | 15% (Russell vs Hakeem) | "Super stars should always win some games"  |
| C12 LeBron shuts out Garnett             | under 2.5%      | under 3%        | 2.65%                   | "probably never 11-0"                       |
| C11 a 99-mind typical player vs his twin | 58–68%          | 58–72%          | 70%                     | (Dan, this review) "Competitiveness maybe?" |
| **C13 (new)** SGA beats Towns            | n/a             | 52–65%          | 55%                     | "SGA losing 66/100 to KAT is wild"          |

## Alternatives considered

- _Speed weights alone:_ SGA reaches 41%. Past a quickness weight of about 0.18, C2 fails: simulated shooting stops ranking like real shooting, because a player's speed is already part of his real numbers.
- _Self-creation at full strength, with penalties below average:_ SGA reaches 54% even without the intangibles change, but Russell wins 8% against Hakeem, Shaq falls to 68% against Tatum, LeBron shuts Garnett out 5% of the time, and C2 fails.
- _All-game presence from competitiveness and aura:_ SGA reaches 56%, but a typical player with 99 intangibles beats much better players. That contradicts the review behind C12.
- _Hand-rated athleticism for SGA and Towns:_ worth about 2 points. Towns's estimated lateral quickness (47) is too close to a typical guard's (50), but rating only the two players in the complaint would be cherry-picking. It stays a follow-up for the wider set of stars.
- _A bonus for blowing by on drives:_ worth under a point. Dropped.

## Consequences

- Quick, high-usage guards do much better against bigs. On a fixed set of 3,000 games, peak against peak:
  - SGA vs Towns: 35% → 55%.
  - Kyrie vs Towns: 26% → 42%.
  - Iverson vs Howard: 18% → 48%.
  - Ja vs Bam Adebayo: 24% → 49%.
  - Harden vs Gobert: 46% → 78%.
  - Full table: [eval](../evals/gameto11-speed.md).
- The costs fall on the low-usage legends and on Shaq's edge:
  - Russell vs Hakeem: 27% → 18%.
  - Tatum vs Shaq: 27% → 32%.
- Every outcome can change, so the minor version goes up to 0.7.0 ([ADR-012](012-gameto11-share-links-and-versions.md)). Old links replay on the new model, with the usual note.
