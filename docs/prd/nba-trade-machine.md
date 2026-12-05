# PRD: NBA Front Office Hub

**Status:** Draft plan · **Owner:** Dan Watson · **App:** `apps/trades` → frontoffice.danwatsonlabs.com
**CBA:** [coverage map](../cba/README.md) · [trade rules](../cba/trade-rules.md) · **Data:** [contracts](../data/contracts-source.md) · [stats](../data/stats-source.md) · **Methods:** [projections plan](../methods/nba-projections-plan.md)

## Problem

A front office makes the same few decisions over and over: keep or move a player, re-sign or let him walk, which exception to spend, how far into the tax to go. Each one needs three answers at once:

1. **Can we?** What the CBA allows, given where the team sits against the cap, tax and aprons, and what it has already done this season.
2. **What does it cost?** Salary, tax and apron effects this season and the next few.
3. **Is it worth it?** How good the player is, how good he'll be, and how the team changes.

Public tools answer one of these at a time. Trade machines check salary matching. Stat sites show past production. Nobody puts the rules, the money and the projected value on one screen with the reasons spelled out.

## Who it's for

- **Primary:** front-office analysts, capologists and strategy staff, and the sports-tech teams that build tools for them.
- **Secondary:** informed fans, and hiring managers judging this work.

## What it does

A hub to evaluate players and teams and to work through player decisions the way a front office would. Every answer shows the rule, the numbers and the source behind it.

## The decisions it supports

| Decision                                | Can we? (CBA)                                     | What does it cost?                      | Is it worth it?                           |
| --------------------------------------- | ------------------------------------------------- | --------------------------------------- | ----------------------------------------- |
| Trade for or away a player              | Matching, aprons, timing, aggregation, cash       | Payroll and tax before and after, 3 yrs | Projected value in and out                |
| Re-sign, extend, or let walk            | Bird level, max/raise limits, extension windows   | Cap hold vs new deal, tax, apron        | Projection over the contract vs the price |
| Pick up or decline an option; QO or not | Option and QO deadlines, RFA rules                | This year and next                      | Projection vs salary                      |
| Sign a free agent                       | Room or which exception, its limits and hard cap  | Salary, tax, apron                      | Projection vs market price                |
| Waive, stretch, or keep                 | Waiver and stretch rules, set-off                 | Dead money by year                      | Roster spot vs production                 |
| Tax and apron plan                      | Apron restrictions, repeater status, frozen picks | Tax bill by year                        | Wins kept vs money saved                  |
| Use or trade a draft pick               | Pick-trading rules, rookie scale                  | Rookie scale cost                       | Expected value of the pick                |

## Phases

### v1 — Cap, contracts and trades

The foundation. Everything here is rules and money, no projections.

1. **Payroll hub.** One page per team, phone first: the takeaway on top ("$4.2M over the first apron; hard-capped at the second apron"), then each player's cap hit by season, guarantees and options. Totals against the cap, tax and both aprons for this season and the next four. A league page ranks all 30 teams.
2. **Cap engine.** Team Salary and Apron Team Salary, cap holds, the luxury tax bill (standard and repeater), exceptions each team still has, and any hard cap it has triggered. All in `packages/cba-rules`.
3. **Trade checker.** Two or three teams, players and cash. A verdict per team: **legal**, **not legal** or **can't tell**, naming the CBA article and section, the numbers and the limit, plus the smallest change that would fix it. Before and after for each team.
4. **Trade search.** Given a team and a goal (get under a line, take on a named player, move a named player), list legal two-team trades, up to three players a side. Each opens in the checker.

### v2 — Players: evaluation and projections

5. **Player page.** Contract, production by season, role, availability, and how he compares with players at similar cap hits.
6. **Projections.** Next one to three seasons with ranges: minutes, rate stats and an overall value measure. Method in the [projections plan](../methods/nba-projections-plan.md); backtested before it's shown.
7. **Contract value.** Projected value over the contract against what it costs, so "worth it" has a number and a range.
8. **Signing rules in the engine.** Max and minimum salaries, raise limits, contract length, Bird levels, extensions, rookie scale, qualifying offers and offer sheets. Needed before any re-sign or signing question can be answered.

### v3 — Teams and decisions

9. **Team evaluation.** How good the team is now (results and underlying ratings) and projected (roster projections × expected minutes), with ranges.
10. **Decision workbench.** Pick a decision from the table above. The hub lists the options, checks each against the CBA, costs it over the next few seasons, and shows the projected value. The reader sets the priorities (win now, save money, keep flexibility); the hub doesn't pick for them.
11. **Scenario plan.** Stack several moves into one plan and see payroll, tax, apron status and projected wins by season.
12. **AI memo.** A written summary of a decision's trade-offs, from the engine's verdicts and numbers only. Replay by default: no key, no cost (ADR 002).

## How it's built

- **Rules** live in `packages/cba-rules`: pure TypeScript, tests first, each test citing its CBA article and section. The app renders verdicts; it never computes them. The [coverage map](../cba/README.md) lists every CBA article and what the engine does with it.
- **Contracts** come from `pipelines/contracts` ([plan](../data/contracts-source.md)). **Stats** from a source still to be cleared ([stats-source](../data/stats-source.md)).
- **Projections** are computed in a Python pipeline and loaded as data. The app shows them with their ranges and backtest results. A model choice gets an ADR.
- Neon Postgres for contracts, stats and projections. The AI layer goes through `services/api`.

## Non-goals

- Not an official capology source. Rule readings and data are dated and versioned, and gaps are listed.
- No prediction of what a team _will_ do; only what it _can_ do and what it would cost.
- No scouting data, medical data or anything not public.
- No single "right answer" to a decision. The hub lays out the options and their trade-offs.

## Success measures

- **Rules:** the engine agrees with a hand-checked set of real transactions, each a Vitest fixture with its source.
- **Data:** each team's player cap hits sum to the league cap page's total on every refresh.
- **Projections:** beat simple baselines (last season, three-season average) on held-out seasons, with ranges that cover the actual result about as often as they claim.
- **Readers:** three testers can say, from the screen alone, why a trade fails and what a re-signing would cost. Tested the way the ACO app was.

## Open questions

- **Contracts source is blocked.** Spotrac refused automated requests for its robots.txt and terms (2026-12-04). See [contracts-source](../data/contracts-source.md#status-blocked).
- **Stats source is not cleared.** Robots.txt is read for the candidates, terms are not. See [stats-source](../data/stats-source.md).
- Apron Team Salary counts items cap-hit tables leave out. How close can v1 get, and how do we show the gap?
- Signing dates, Bird status and trade-acquisition dates drive many rules. Is there a source, or does the engine say "can't tell"?
- Draft pick ownership and protections: which source?
- Which value measure do projections end in (a public plus-minus estimate, or our own)? Decided in the projections ADR.
