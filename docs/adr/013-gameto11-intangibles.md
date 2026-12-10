# ADR-013: Game to 11 rates what box scores can't see: competitiveness, clutch and aura

**Status:** Accepted · **Date:** 2026-12-10

## Context

Box scores measure what a player did, not who he was. Review of model 0.5.0: "LeBron should beat KG, but probably never 11-0 cuz he's too competitive and a psycho." In 0.5.0 LeBron shut Garnett out in about 1 game in 19, because nothing in the model knew that Garnett was one of the fiercest competitors who ever played. The same gap let players with a reputation for shrinking late, and players who owned big moments, play identical fourth quarters.

There's no dataset for this. Clutch stats only exist from 1996-97, they're noisy at any sample a career gives, and they don't exist at all for Russell, West or Havlicek.

## Decision

- **Three curated ratings, 0 to 100, on one all-time scale where 50 is a typical NBA player.** The file is `data/gameto11/mental.csv`, one row per player with a short note in my own words and the sources behind it. The export copies them into each player's profile as `mental` ([model spec, section 2](../gameto11/model-spec.md#where-each-field-comes-from)).
  - **Competitiveness:** how hard he fights when he's behind.
  - **Clutch:** how he plays when the game is on the line.
  - **Aura:** how much his presence rattles the other player when the game is on the line.
- **Who is rated:** every legend (the Hall of Famers and all-time top-200 players in `legends.csv`), every featured player, and today's stars with a look: 337 players. Everyone else plays as a typical player (50s). A test checks the coverage.
- **The sources, in order of weight:** Bill Simmons's _The Book of Basketball_ (2009), for the Pyramid's judgments on who competed, who choked and who rose; Bleacher Report's lists of the most clutch, most intimidating and most intense players; Fadeaway World's greatest competitors; the NBA's Clutch Player of the Year winners (2023 on); each player's playoff record and famous moments; and, as a soft cross-check only, how his true shooting changed in the playoffs in this database (it penalizes high-usage stars, so it never decides a rating). The notes are paraphrase. No book text is stored in the repo.
- **What they do in a game: only make chances, only in their moments, in logits** ([model spec, Intangibles](../gameto11/model-spec.md#intangibles)).
  - When a player trails, his competitiveness lifts his own shots and cuts the leader's, growing with the deficit up to 4 points. The defensive half is the bigger one, because most 11-0 games are runs where the loser never gets the ball back.
  - When the game is on the line (the leader has 8 or more and the margin is 2 or less), the shooter's clutch lifts his shots and the defender's aura cuts them.
  - A rating of 50 moves nothing. Under 50 works the other way: a shaky closer misses more late.
- **Calibration** ([section 6](../gameto11/model-spec.md#6-calibration), C10–C12): competitiveness makes blowouts rare without making upsets common; a much better player still beats a typical player with the greatest mind ever; and LeBron beats Garnett more than 60% of the time but shuts him out less than 2.5% of the time.
- **They're factors like any other.** The "why" evens each one out in turn, so "Clutch is the difference" can be the takeaway. The tale of the tape shows them under "Intangibles", with each player's note.
- **Model 0.6.0.** Every outcome can change, so the minor version goes up ([ADR-012](012-gameto11-share-links-and-versions.md)). Two typical players play exactly the games they did before: the golden logs change only in their version line.

## Alternatives considered

- _Clutch stats from play-by-play:_ only from 1996-97, noisy, and missing for half the legends. Rejected as a source; kept as a sanity check for modern players through the playoff cross-check.
- _One "legend" rating:_ simpler, but it can't say what Dan's example needs: Garnett competes as hard as anyone and still isn't a closer.
- _A flat bonus to every shot:_ that's just more skill, and it would double-count what the box scores already measure. These ratings only act in their own moments.
- _Fitting the strengths:_ there's nothing to fit them to. They're judgment, held by the calibration targets, like the rest of the model ([ADR-009](009-gameto11-era-relative-ratings.md)).

## Consequences

- Matchups move. Russell against Wilt goes from about 36% to 46%, Harden against Lillard flips, and blowouts get rarer across the board, since most rated players compete harder than a typical one. Results: [eval](../evals/gameto11-intangibles.md).
- The ratings are opinions with sources, and the app says so on the tale of the tape. Changing one is a data change: edit the row, rerun the export.
- Players outside the 337 are all typical. If a non-legend matchup needs a rating, it gets a row, not a default change.
