# Front Office Hub: workflows and app structure

**Status:** Plan · **Date:** 2026-12-05 · **Parent:** [PRD](nba-trade-machine.md)

The hub is an executive tool, not a fan tool. A GM or capologist opens it to make a decision about their own team. Today it is a set of separate calculators, each a page in a sidebar list. This plan turns it into a workspace: **start from your team, drill into a player, try a move, and see what it does to the team now and in later seasons.**

## The questions it answers, in the order an executive asks them

1. **Where do we stand?** Payroll against the cap, tax and aprons, this season and the next four. Tax bill. Who is on the books and for how long.
2. **Who is worth what?** For each player: how good he has been, how good he will be (with a range), what he costs, and what that production would cost on the open market. The gap is surplus value.
3. **When is he worth the most?** Surplus value by season over his contract and age curve. Peak trade value is the season his surplus, and how much of the contract it covers, is highest.
4. **What should we do?** Moves that make sense: trades that match salary and add surplus or wins, players near their peak, contracts going negative, room or exceptions to use.
5. **What if?** Stack moves into a scenario and compare it with standing pat: payroll, tax, aprons and projected strength, season by season.
6. **How do we compare?** Every team and player in the league on the same measures.

## Structure

The sidebar shrinks to four places. Your team, picked once and remembered, frames everything else.

| Place         | URL                                | What it is                                                                                                                  |
| ------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Team**      | `/team/[code]`                     | The workspace. Tabs: Overview · Roster · Cap outlook · Moves                                                                |
| **Player**    | `/player/[id]`                     | One player: performance, projection, contract vs value by season, trade window, league rank, and the moves open to his team |
| **Scenarios** | `/team/[code]/scenario`            | Stack moves (trade, sign, re-sign, waive) and compare with standing pat. Saved in the browser, shareable by URL             |
| **League**    | `/league/players`, `/league/teams` | Every player and team on the same measures, sortable, filterable                                                            |

The calculators (trade checker, signing, re-signing, contract check, rookie scale, waive) stay. They become **tools a move opens**, already filled in from the player or team you were on, instead of the main way in. They stay reachable under "Rules tools" in the sidebar.

### Team workspace tabs

- **Overview.** Status line ("$3.5M over the tax"), the four lines, tax bill, strength rank, and three or four flags written as decisions: "Two players near peak trade value", "$12M under the first apron: room to take salary", "Starting five ranks 4th; bench ranks 22nd".
- **Roster.** One row per player: age, salary, projected Game Score with range, market value, surplus, years left, trade window. Sorted by surplus. Every name opens his player page.
- **Cap outlook.** Committed salary by season against projected lines, with a tax bill and apron status for each season, and who comes off the books when.
- **Moves.** Trade ideas (from the trade finder, ranked by surplus and fit), players to sell high, contracts to move, room and exceptions available.

### Player page

- Header: name, team, age, position, salary, years left, rank among the league and at his position.
- **Performance:** Game Score by season, with box-score lines.
- **Projection:** next season with an 80% range, and the next three seasons along the age curve.
- **Contract vs value:** salary and market value by season, and surplus between them, against the league curve for players his age and level.
- **Trade window:** the season his value peaks, in plain words ("Value peaks now and falls about $4M a season after").
- **Moves:** "Trade him", "Re-sign him", "Waive him". Each opens the matching tool, filled in.

## Models it needs

| Model                                            | Where                   | Status                                                                                   |
| ------------------------------------------------ | ----------------------- | ---------------------------------------------------------------------------------------- |
| Projection, next season, with range              | `packages/player-model` | Done (v0); age curve in PR #63                                                           |
| Projection, seasons 2–4                          | `packages/player-model` | To build: repeat the age curve, widen the range each season                              |
| **Market value:** salary a projection would draw | `packages/player-model` | Building now: league fit of salary on projected Game Score, from this season's contracts |
| Surplus and trade window                         | `packages/player-model` | To build, once contract years exist                                                      |
| Team strength after moves                        | `packages/player-model` | Exists (`rosterStrength`); needs to take a scenario                                      |
| Cap, tax and aprons by season                    | `packages/cba-rules`    | Rules exist; needs salaries by season                                                    |

## Data gap: contract years

The salary source ([contracts-source](../data/contracts-source.md)) has **2026-27 only**. Cap outlook, surplus by season and the trade window all need each player's remaining seasons, options and guarantees. Until that's in place:

- Screens that need it show this season only, with "Contract years not loaded" in place of later seasons.
- Market value and this season's surplus work now.

The source for contract years is an open decision. It must be a named source whose terms allow this use, the same bar as the current data.

## Build order

Each step is its own small PR.

1. This plan.
2. Market value engine (`fitMarketValue`), test-first. The player page PR checks it against actual salaries.
3. Player page: performance, projection, this season's value and surplus, links into tools.
4. Team workspace with tabs; roster tab with value and surplus. The sidebar slims to four places.
5. Multi-season projection.
6. Contract years source, then cap outlook, surplus by season and trade window.
7. Scenarios: staged moves, compared with standing pat.
8. Moves tab: ranked trade ideas and sell-high flags.
9. League views on the same measures.
