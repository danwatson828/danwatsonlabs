# ADR-011: Game to 11 uses real names, caricatures and team colors, with no disclaimer

**Status:** Accepted · **Date:** 2026-12-08

## Context

The first draft of the [PRD](../prd/gameto11.md) played it safe: original cartoon characters that looked like no one, no team names, colors, uniforms or numbers, and an "unofficial, not affiliated" disclaimer. Reviewing it on 2026-12-08, Dan wanted the players distinct and knowable, and team names were "a must".

## Decision

- **Real player names and team names everywhere:** search, cards, scoreboard, commentary, share image. Team names are the ones the player played under ("Philadelphia Warriors"), from a curated franchise-history table, because the database files old games under today's franchise.
- **Caricatures for featured players:** face, hair, skin tone, build and signature look. Everyone else gets a generic cartoon face on a body built from their measurements. Caricatures are drawn for this app, not traced from photos, which belong to their photographers.
- **Jerseys:** the team's colors from the player's window, the team name in the app's own lettering, and the number worn there. **No logos**, league or team (open question P16).
- **No player quotes, real or invented.** Every line belongs to the app's fictional commentator. A test fails any line that makes a player the speaker.
- **No real broadcasters'** voices or catchphrases.
- **No disclaimer.** Results still read as simulations ("In 10,000 simulated games…").
- This is Dan's call as the owner, made knowingly, as with the data sources ([stats source](../data/stats-source.md), [ADR-007](007-contract-years.md)).

## Alternatives considered

- _Original characters, no team marks, a disclaimer:_ the first draft. Lower risk, but less recognizable and less fun, and fans can't tell at a glance who's playing.
- _Licensed names and marks:_ not available to a portfolio project.

## Consequences

- The app takes on right-of-publicity and trademark risk with real names, likenesses and team colors. Nothing is sold, and there are no ads.
- **Easy to undo.** Caricature parts, team colors and jersey numbers are data, not code. If a rights holder objects, the app can switch players to generic faces and app colors by changing data, without a rewrite.
- Team colors bring contrast work: jersey text is adjusted per team to meet AA, and a test checks every team.
- Curation grows: a franchise-history table for every franchise-season, and jersey numbers and caricature parts for about 100 featured players.
