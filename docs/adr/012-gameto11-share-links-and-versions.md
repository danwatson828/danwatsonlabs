# ADR-012: Game to 11 recreates games from the link, and old links replay on the current model

**Status:** Accepted · **Date:** 2026-12-08

## Context

Sharing is half of Game to 11: "Jordan beat LeBron 11–9, watch it." A shared game has to replay exactly, but the model and the data will keep changing (new calibration, fixed curation, a new season). The app is static, with no database ([PRD](../prd/gameto11.md), P10).

## Decision

- **The link is the game.** `?a=jordan&b=lebron&seed=42` plus optional `aw`/`bw` (peak or career) and `v`. The engine recreates the event log from these, and logs are never stored. The parsing rules are in the [model spec, section 10](../gameto11/model-spec.md#10-share-links).
- **Versions:**
  - **Model version (major.minor.patch).** Major: a rule changes ([ADR-010](010-gameto11-game-rules.md)). Minor: anything that can change an outcome (a parameter, the move list, how rolls are keyed). Patch: nothing that changes outcomes (commentary lines, animation, layout).
  - **Data version:** the export's `asOf` and SHA-256. Any change to ratings or curated fields changes it.
    - _Update, 2026-12-10:_ until then the SHA-256 was the database snapshot's alone, so a curated rating or an export fix left the version unchanged. It now covers every player file the export writes (`dataSha256`), and links use it.
- **`v` in the link** is the model's major.minor and the first six characters of the data hash. The Share button adds it.
- **When `v` doesn't match,** the app replays the same matchup and seed on the current model and data, with a note: "This game was first played on an older version of the model." Old engines and old data aren't kept.
- **Golden logs** (fixed fictional matchups and seeds) are checked byte for byte. Any change that alters them fails the test until the model version is bumped.

## Alternatives considered

- _Store each shared game's event log:_ exact forever, but it needs a database and writes on every share, for a static app.
- _Keep every old engine and data version:_ exact forever, but the bundle and the curation history grow with every release.
- _No version in the link:_ old links would quietly show a different game, and nobody would know why.

## Consequences

- An old link can show a different game from the one first shared, but it says so.
- Commentary and animation changes are free: they're patch versions and never break links.
- Calibration and curation changes do break exact replays, so they're batched rather than shipped one at a time.
- If exact old replays ever matter more than this, storing logs is the upgrade path, and it would need its own ADR (a database for the app).
