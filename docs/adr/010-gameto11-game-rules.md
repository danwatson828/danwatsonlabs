# ADR-010: Game to 11's rules and what counts as a possession

**Status:** Accepted, except the headline number (open question M21) · **Date:** 2026-12-08

## Context

Pickup 1-on-1 has no single rulebook. Scoring, the target, win-by-two, fouls and who starts all vary by court. The simulation, the win probability, the event log and every share link depend on one fixed set ([model spec, section 1](../gameto11/model-spec.md#1-game-rules)).

## Decision

- **Scoring:** 1 point inside the arc, 2 beyond it. Everyone plays on a modern court with an arc.
- **Target:** first to 11, win by 2, and the game ends at 15 no matter the margin.
- **Make-it-take-it:** the scorer keeps the ball and checks it at the top.
- **After a stop:** a defensive rebound or steal flips the ball, and the new offense clears it past the arc before it can score.
- **Fouls:** no free throws. A foul on a miss gives the offense the ball back. A make through contact counts.
- **Who starts:** the first player picked (`a` in the link). Dan decided this on 2026-12-08.
- **Not modeled:** shot clock, out of bounds, timeouts, fatigue, injuries.
- **A possession** runs from a check or a clear until the ball changes hands or someone scores. An offensive rebound and putback stay inside it.
- **The headline win probability averages both starting orders** (5,000 games each). It answers "who's better" without depending on who was picked first. What the first ball is worth is shown on its own. This part is still open (M21).
- The rules live in the engine's versioned parameter file. Changing any of them is a major model version.

## Alternatives considered

- _2s and 3s:_ the usual count for longer games, to 21. For a game to 11, 1s and 2s is the common count, and it makes a deep shot worth double, which sharpens the shooter-versus-slasher argument.
- _Free throws on fouls:_ an extra mechanic that 1-on-1 players rarely use, and one more thing to explain.
- _Shoot for the ball:_ the first draft's choice. Dan picked "first player picked starts" instead, which is simpler to watch.
- _Headline from the game as played (first pick starts):_ would make the answer change with pick order. Kept as the alternative in M21.

## Consequences

- Make-it-take-it allows runs, even 11–0 shutouts, and the first ball can matter. Reporting its worth keeps that visible instead of hiding it in the headline.
- A rules change makes old links replay a different game. That's a major version, handled by [ADR-012](012-gameto11-share-links-and-versions.md).
- Tests check each rule on every generated game (end conditions, make-it-take-it, clears before shots, no free throws) and that the safety stop at 400 possessions is never reached.
