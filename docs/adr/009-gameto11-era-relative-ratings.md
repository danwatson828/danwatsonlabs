# ADR-009: Game to 11 rates skills against each player's own era, and bodies as they are

**Status:** Accepted · **Date:** 2026-12-08

## Context

Game to 11 ([PRD](../prd/gameto11.md), [model spec](../gameto11/model-spec.md)) puts any two players from 1946-47 to 2025-26 on one court. Their raw numbers don't compare. Pace was far higher in the 1960s, so rebounds and points per game were inflated. Before 1979-80 there was no three-point line. Shooting percentages rose across the decades. And early box scores are thin: the database records steals, blocks, turnovers and the offensive/defensive rebound split in full only from 1983-84, and field-goal attempts in only 44% of 1950s games.

A 1-on-1 game also needs something stats don't have: two real bodies meeting.

## Decision

- **Skills are era-relative.** Each rate stat becomes a _z_-score against peers in the same seasons (500+ minutes, or 40+ games where minutes weren't recorded), counted only over games where the stat was recorded. The engine treats _z_ = 0 as an average player in any era.
- **No era-strength adjustment in v1.** An average 1955 player counts the same as an average 2025 player. Dan decided this on 2026-12-08 (model spec M2).
- **Bodies are absolute.** Height, weight, wingspan and reach are used as measured: listed heights from the database, and combine barefoot measurements where curated. Athletic ratings (first step, lateral quickness, vertical, strength) sit on one all-time 0–100 scale.
- **Missing stats are estimated, not zeroed.** A ridge model fitted on 1983–2025 players fills gaps. Partial coverage blends measured and estimated values by how much evidence there is. Every rating carries its uncertainty and a source tag, and each player's window is tagged solid, some gaps or thin.
- **Two windows per player:** peak (best three seasons, the default) and career, both computed in the export (`pipelines/nba/gameto11_export.py`). The engine only reads the ratings.

## Alternatives considered

- _Raw numbers:_ rewards high-pace eras and modern shooting volume, and can't rate anyone before 1979-80 from deep.
- _Translate every era to today with a league-strength factor:_ the factor is the very thing fans argue about, and any value we picked would decide most cross-era matchups by itself. Left for a v2 slider, so the user owns that call.
- _Era-relative bodies:_ would turn a 6'9" center from the 1960s into a "7'2"" one, which makes no sense when two real bodies meet.

## Consequences

- The most-argued call is out in the open: the app says skills are measured against each player's own era, and v2 can add the slider.
- Early-era players get wider data ranges and a "thin" tag where their box scores are sparse. That's honest, but some legends will show it (George Mikan's rebounds are recorded in 8% of his games).
- Ratings are data. A change to how they're computed bumps the data version, and that changes share links ([ADR-012](012-gameto11-share-links-and-versions.md)).
