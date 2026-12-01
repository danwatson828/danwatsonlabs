# PRD: NBA Trade Machine

**Status:** Draft placeholder · **Owner:** Dan Watson · **App:** `apps/trades` → trades.danwatsonlabs.com

## Problem

- Existing trade machines check salary matching but rarely explain _why_ a trade fails under the current CBA (aprons, aggregation, hard caps).
- Legality alone doesn't tell you whether a trade is good for each side.

## Target users

- Front-office analysts and capologists (and the sports-tech teams building tools for them).
- Secondary: informed fans, recruiters evaluating this work.

## Core flows (v1 candidates)

- Build a 2–3 team trade and get a pass/fail verdict with the specific rule and numbers behind it.
- See each team's cap, tax, and apron position before and after.
- See a player-value comparison and an AI-written explanation of the trade-off (replay by default).

## Non-goals

- Not an official capology source. Data and rule interpretations are documented and versioned.
- No live transaction feed in v1.

## Success measures

- TBD. Draft: rules-engine agreement with a hand-verified set of real trades (Vitest fixtures).

## Open questions

- Contract data source and refresh cadence (see `pipelines/nba`).
- Which CBA provisions are in scope for v1 (salary matching tiers, apron restrictions, aggregation, TPEs)?
