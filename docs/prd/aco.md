# PRD: MSSP ACO Performance Explorer

**Status:** Draft placeholder · **Owner:** Dan Watson · **App:** `apps/aco` → aco.danwatsonlabs.com

## Problem

- MSSP results are public but released as wide CSVs that are hard to compare across ACOs, tracks, and years.
- Which ACO characteristics are associated with earning shared savings? Today that's hard to answer without an analyst.

## Target users

- Health-system and ACO strategy/analytics leads benchmarking against peers.
- Secondary: health-policy readers and recruiters evaluating this work.

## Core flows (v1 candidates)

- Look up an ACO and see benchmark vs. expenditure, savings/losses, and quality score over time.
- Compare peer ACOs (track, size, region, assignment type).
- Ask a natural-language question and get an answer that cites the exact CMS file and fields used (AI, replay by default).

## Non-goals

- No beneficiary-level or PHI data. Public use files only.
- Not a replacement for CMS financial reconciliation.

## Success measures

- TBD. Draft: time-to-answer for a peer-benchmark question, and answer accuracy on an eval set (`docs/evals`).

## Open questions

- Which performance years to support at launch?
- Which methodology caveats (benchmark rebasing, regional adjustment) must appear inline?
