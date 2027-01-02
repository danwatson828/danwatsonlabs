# Game to 11: model spec

**Status:** Draft, no code yet · **PRD:** [Game to 11](../prd/gameto11.md) · **Data:** [stats source](../data/stats-source.md) · **Engine:** `packages/gameto11-engine` (planned)
**ADRs:** [009 era-relative ratings](../adr/009-gameto11-era-relative-ratings.md) · [010 game rules](../adr/010-gameto11-game-rules.md) · [012 share links and versions](../adr/012-gameto11-share-links-and-versions.md) · [013 intangibles](../adr/013-gameto11-intangibles.md)

## In short

- **Skills are measured against the player's own era. Bodies are measured in inches.** A center who blocked shots at two standard deviations above the league in 1965 gets the same rim-protection rating as one who did it in 2015. But a 6'9" center is still 6'9" against a 7-footer.
- **Peak or career.** Each player can be rated on their best three seasons (the default) or their whole career.
- **The game is played one possession at a time.** Each possession asks the same questions in order: is the ball lost, which move, how open, blocked or not, in or out, who gets the rebound.
- **One game for the show, 10,000 for the answer.** The game on screen uses the seed in the link. The win probability comes from 10,000 games on a fixed seed for the matchup, so it doesn't change between visits.
- **The "why" comes from evening things out.** Rerun the games with one factor made equal (both players get the same quickness, say) and see how far the win probability moves.
- **Thin data shows up as a wider range, never as false precision.** Stats that early box scores didn't record are estimated, tagged, and their uncertainty widens the win probability's range.
- **Nothing here is fitted to real 1-on-1 games.** No NBA games exist, and the 52 that Unrivaled's WNBA players have played are too few to fit to, so they're a [test](../evals/gameto11-real-games-v0.md): it called 27. The model is calibrated so it reproduces what real box scores do show (see [Calibration](#6-calibration)), and the app says so.
- **What box scores can't see is rated by hand.** Competitiveness, clutch and aura, curated for 337 legends and stars, move make chances only when a player is behind or the game is on the line ([Intangibles](#intangibles)).
- **One deliberate exception: Brian Scalabrine almost always wins.** His curated profile is elite, so the model treats him as a great player and the "why" credits ordinary skills. The app never names it ([Scalabrine](#scalabrine)).

Notation, used throughout: _z_ is an era-relative rating (0 is average for the player's seasons, +1 is one standard deviation better). σ(x) = 1 / (1 + e^−x), and logit is its inverse. Athletic ratings run 0–100; body sizes are in inches and pounds. Every number marked _start_ is a starting value that calibration may change.

## 1. Game rules

| Rule         | v1                                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Scoring      | 1 point inside the arc, 2 beyond it. Everyone plays on a modern court with an arc, whatever their era.                        |
| Target       | First to 11, win by 2. The game ends at 15 no matter the margin.                                                              |
| Who starts   | The first player picked (`a` in the link) starts with the ball.                                                               |
| After a make | Make-it-take-it: the scorer keeps the ball and checks it at the top.                                                          |
| After a stop | A defensive rebound or a steal flips the ball. The new offense must clear it past the arc before scoring (logged as `clear`). |
| Fouls        | No free throws. A foul on a miss gives the ball back to the offense for a new check. A make through contact counts.           |
| Not modeled  | Shot clock, out of bounds, timeouts, fatigue, injuries.                                                                       |
| Safety stop  | 400 possessions. If a game ever hits it, the leader wins and the log says so. A test proves real games never come close.      |

A **possession** runs from a check or a clear until the ball changes hands or someone scores. An offensive rebound and putback stay inside the same possession.

## 2. Player profile

### Where each field comes from

| Tag           | Meaning                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db`          | Recorded in the NBA Analytics database (box scores from 1946-47 to 2025-26; see [stats source](../data/stats-source.md)).                               |
| `db-est`      | Computed from the database's box scores by a published formula. Advanced stats before 1996-97 use `estimate_advanced` in `pipelines/nba/espn_feed.py`.  |
| `curated`     | Entered by hand with a cited source (combine measurements, award records, published shot charts, team histories).                                       |
| `curated-est` | Entered by hand as an estimate, with the reasoning written next to it.                                                                                  |
| `imputed`     | Filled by the imputation model ([section 4](#4-era-relative-ratings-and-missing-stats)) because the stat wasn't recorded, or the player isn't featured. |

**Identity**

| Field        | What it is                                | Source                          | When missing                                                                                                                                                                                                                         |
| ------------ | ----------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `slug`       | URL key, e.g. `jordan`                    | curated (featured) or generated | Generated as `first-last` (rules in [section 10](#10-share-links))                                                                                                                                                                   |
| `aliases`    | Other URL keys, e.g. `mj`                 | curated                         | None                                                                                                                                                                                                                                 |
| `dbPlayerId` | Database player id                        | `db`                            | Not in the pool                                                                                                                                                                                                                      |
| `name`       | Display name                              | `db`                            | n/a                                                                                                                                                                                                                                  |
| `years`      | First and last season                     | `db`                            | n/a                                                                                                                                                                                                                                  |
| `position`   | G, F, C or a pair (G-F, F-C)              | `db` (`v_players.position`)     | Inferred from height; 55 players lack it. Height also wins when it contradicts the label (model 0.8.0): the database lists 100 players wrong, among them Mutombo, Divac and Garnett as guards. A classifier catches 8 more (ADR-016) |
| `era`        | Era badge for each window's middle season | computed                        | n/a                                                                                                                                                                                                                                  |
| `featured`   | One of the ~100 fully curated players     | curated                         | false                                                                                                                                                                                                                                |

**Body.** Absolute, never era-relative.

| Field                                                   | What it is                                                                                                                 | Source                                                                                                | When missing                                                                                                           |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `heightIn`                                              | Height in inches                                                                                                           | `db` (`v_players.height_inches`), listed height                                                       | `curated` from public records. Mostly players who started before 1950 (up to about 10% of them)                        |
| `weightLb`                                              | Weight in pounds (one listed value per career)                                                                             | `db` (`v_players.weight_lbs`)                                                                         | Same as height                                                                                                         |
| `wingspanIn`                                            | Fingertip to fingertip                                                                                                     | `curated` from combine measurements (2000 on) or cited reports                                        | `imputed`: height plus the average wingspan gap for the position, ±2.5 in                                              |
| `standingReachIn`                                       | Standing reach                                                                                                             | `curated` from combine measurements                                                                   | `imputed` from height and wingspan                                                                                     |
| `firstStep`, `lateralQuickness`, `vertical`, `strength` | 0–100 on one all-time scale                                                                                                | `curated` from combine sprint, lane agility, vertical and bench tests (2000 on); `curated-est` before | `imputed` from stats and size (section 4), with a wide range                                                           |
| `handle` (model 0.4.0)                                  | Ball handling, 0–100 on the same scale                                                                                     | `curated-est` for featured players: no box score measures dribbling into a move from the check        | `imputed` from height, assists and usage: 50 − 3 × (height − 78) + 5 × _z_(ast) + 3 × _z_(usage) + 9 × _z_(Game Score) |
| `opponent` (per window, model 0.4.0)                    | The usual opponent: the average body for the window's era and the player's position (G, F or C), featured players left out | computed in the export                                                                                | n/a                                                                                                                    |
| `field` (per window, model 0.8.0)                       | The average body for the window's era across every position, featured players left out. Rebound edges are measured from it | computed in the export                                                                                | n/a                                                                                                                    |

**Team and look.** For the jersey, the cards and team search.

| Field                   | What it is                                                                       | Source                                                                                                                                           | When missing                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `teams`                 | Every franchise played for, with seasons and games                               | `db` (team on each game). The database files old games under today's franchise (Wilt Chamberlain's 1960 games sit under GSW)                     | n/a                                                                                            |
| `windowTeam`            | The team with the most games in the window (peak or career)                      | computed                                                                                                                                         | n/a                                                                                            |
| Team name, city, colors | As they were in those seasons ("Philadelphia Warriors", not today's name)        | `curated` franchise-history table (`data/gameto11/teams.csv`), keyed by franchise and season. The database's 10 early defunct teams are included | Today's name and colors, flagged in the export                                                 |
| `jerseyNumber`          | The number worn for `windowTeam`                                                 | `curated` for featured players                                                                                                                   | `db` (`v_players.jersey_number`): one number per career, which may not match that team; tagged |
| `look`                  | Caricature parts: face, hair, skin tone, accessories (goggles, headband, sleeve) | `curated` for featured players, drawn for this app                                                                                               | A generic cartoon face in one neutral cartoon shade (PRD P18)                                  |

**Production.** From the rating window, regular season only. All `db`.

| Field                                                       | Recorded in full from                                                          | Before that                                                        |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Games, points, made field goals, made free throws           | 1946-47                                                                        | n/a                                                                |
| Free-throw attempts, so FT% and FT rate                     | 1948-49 (92% of games before)                                                  | Measured over the games that have them                             |
| Field-goal attempts, so FG% and 2P%                         | 1974-75                                                                        | Measured over the games that have them (44% of games in the 1950s) |
| Minutes, so per-36 rates                                    | 1975-76                                                                        | Per game, with the confidence lowered                              |
| Total rebounds and assists; fouls                           | 1974-75; fouls 1975-76                                                         | Measured over the games that have them                             |
| Offensive and defensive rebounds, steals, blocks, turnovers | 1983-84                                                                        | Partly 1973–1982; `imputed` before                                 |
| Three-point makes; attempts, 3P% and 3PA rate               | Makes 1979-80 (the line's first season); attempts 1983-84, 88% of games before | `imputed` from FT% ([section 4](#three-point-shooting))            |
| Usage, assist %, rebound %, turnover ratio, PIE             | 1996-97 (`player_advanced_stats`)                                              | `db-est` from box scores where the inputs exist                    |
| Coverage: the share of window games with each stat recorded | computed                                                                       | n/a                                                                |

**Style.** Curated.

| Field                | What it is                                                                                                                                                  | Source                                                          | When missing                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------- |
| `shotMix`            | Shares of rim, post, floater, midrange and three. Sums to 1. The three share is pinned within 0.02 of the database's 3PA/FGA wherever threes were recorded. | `curated` from published shot charts (1996 on) or `curated-est` | `imputed` from position, height, 3PA rate and FT rate |
| `signatureMoves`     | Up to three, each a move from the fixed list in [section 5](#5-one-possession) with a plain label ("baseline fadeaway"; PRD P17)                            | `curated`                                                       | None. The player uses the plain move list             |
| `allDefense`, `dpoy` | All-Defensive selections (from 1968-69) and Defensive Player of the Year awards (from 1982-83)                                                              | `curated` from public award records                             | 0                                                     |
| `skillBoost`         | A curated lift to every skill rating, in standard deviations ([section 5](#scalabrine))                                                                     | `curated`, Brian Scalabrine only                                | Left out for everyone else                            |
| `mental`             | Competitiveness, clutch and aura, 0–100 where 50 is a typical player, with a one-line note ([Intangibles](#intangibles))                                    | `curated-est`, from `data/gameto11/mental.csv`                  | Left out: the engine plays him as typical (50s)       |

**Ratings the engine uses.** Built by the export from the fields above, once for the peak window and once for the career. Era-relative _z_ unless noted. The weights are _start_ values, set in calibration.

| Rating             | Built from                                                                                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `finishing`        | 0.7 × _z_(2P%) + 0.3 × _z_(FT rate). FG% stands in for 2P% before 1979-80, when every shot was a two.                                                                                              |
| `midrange`         | 0.75 × _z_(FT%) + 0.25 × _z_(2P%). FT% measures touch and is recorded in nearly every game of every era.                                                                                           |
| `three`            | 3P% pulled toward the 3P% that FT% predicts (see [Three-point shooting](#three-point-shooting)).                                                                                                   |
| `creation`         | _z_(usage). High-usage players are used to making their own shot, which is all 1-on-1 is.                                                                                                          |
| `ballSecurity`     | −*z*(turnover ratio).                                                                                                                                                                              |
| `offReb`, `defReb` | _z_(offensive rebound %), _z_(defensive rebound %).                                                                                                                                                |
| `hands`            | _z_(steals per 36).                                                                                                                                                                                |
| `rimProtection`    | _z_(blocks per 36).                                                                                                                                                                                |
| `onBallDefense`    | 0.4 × `hands` + 0.3 × lateral quickness (as a _z_ across the pool) + 0.3 × an award prior from `allDefense` and `dpoy`, each counted at its rate over the seasons the award existed (model 0.7.0). |
| `foulDraw`         | _z_(FT rate).                                                                                                                                                                                      |
| `foulProne`        | _z_(fouls per 36).                                                                                                                                                                                 |

Every rating carries a value, a standard deviation (`sd`, its uncertainty) and a source tag.

### Example profile (fictional)

Per the repo's data-honesty rule, examples are made up. A real profile has a `peak` and a `career` block of the same shape; this one shows `peak`.

```json
{
  "slug": "example-wing",
  "aliases": ["ex-wing"],
  "dbPlayerId": null,
  "name": "Example Wing (fictional)",
  "years": [1988, 2001],
  "position": "G-F",
  "featured": true,
  "body": {
    "heightIn": { "v": 78, "src": "db" },
    "weightLb": { "v": 215, "src": "db" },
    "wingspanIn": { "v": 83, "sd": 2.5, "src": "imputed" },
    "standingReachIn": { "v": 103, "sd": 2, "src": "imputed" },
    "firstStep": { "v": 90, "sd": 6, "src": "curated-est", "note": "fictional example" },
    "lateralQuickness": { "v": 85, "sd": 6, "src": "curated-est", "note": "fictional example" },
    "vertical": { "v": 92, "sd": 5, "src": "curated-est", "note": "fictional example" },
    "strength": { "v": 70, "sd": 8, "src": "curated-est", "note": "fictional example" }
  },
  "look": {
    "face": "example-wing-01",
    "skinTone": 4,
    "hair": "short",
    "accessories": ["headband"]
  },
  "peak": {
    "seasons": [1991, 1993],
    "era": "three-point-line",
    "team": { "franchise": "EXA", "name": "Example City Comets", "colors": ["#1B3FA0", "#F2C230"] },
    "jerseyNumber": { "v": "8", "src": "curated" },
    "ratings": {
      "finishing": { "z": 1.9, "sd": 0.15, "src": "db" },
      "midrange": { "z": 1.6, "sd": 0.15, "src": "db" },
      "three": { "z": 0.4, "sd": 0.35, "src": "db" },
      "creation": { "z": 2.4, "sd": 0.1, "src": "db-est" },
      "ballSecurity": { "z": 0.8, "sd": 0.2, "src": "db" },
      "offReb": { "z": 0.5, "sd": 0.2, "src": "db" },
      "defReb": { "z": 0.3, "sd": 0.2, "src": "db" },
      "hands": { "z": 2.1, "sd": 0.2, "src": "db" },
      "rimProtection": { "z": 0.9, "sd": 0.2, "src": "db" },
      "onBallDefense": { "z": 1.8, "sd": 0.3, "src": "db-est" },
      "foulDraw": { "z": 1.2, "sd": 0.15, "src": "db" },
      "foulProne": { "z": -0.4, "sd": 0.2, "src": "db" }
    },
    "coverage": { "fga": 1, "minutes": 1, "oreb": 1, "stl": 1, "blk": 1, "tov": 1, "fg3a": 1 },
    "confidence": "solid"
  },
  "shotMix": {
    "rim": 0.32,
    "post": 0.08,
    "floater": 0.05,
    "mid": 0.4,
    "three": 0.15,
    "src": "curated"
  },
  "signatureMoves": [{ "move": "fadeaway", "label": "baseline fadeaway" }],
  "allDefense": { "v": 6, "src": "curated" },
  "dpoy": { "v": 1, "src": "curated" },
  "asOf": "2026-12-08",
  "sha256": "…"
}
```

## 3. Peak or career

Each player has two rating windows, and the link says which one each side uses (`aw`, `bw`; see [section 10](#10-share-links)).

- **Peak (default): the best three consecutive seasons**, by era-relative Game Score per 36 (Hollinger's Game Score, the measure in [ADR-006](../adr/006-player-value-v0.md)). Per game stands in where minutes are recorded in under 80% of the player's games.
- **Career: every qualifying season**, weighted by minutes, so rookie and late-career seasons count. A long decline pulls a career rating down; that's the honest difference from peak.
- A season qualifies with at least 40 games (or half the schedule in a short season).
- Game Score terms that weren't recorded that season (steals, blocks, turnovers, the rebound split) are left out, and the _z_ is taken within the season, so seasons on either side of a recording change still compare fairly.
- Fewer than three qualifying seasons: peak uses all of them, the same as career. Ratings inside a window are weighted by minutes (by games where minutes are thin).
- The jersey follows the window: the team with the most games in it, in that team's colors of those seasons.
- Regular season only.

## 4. Era-relative ratings and missing stats

### Era-relative ratings

For each season and each rate stat:

1. **Peers.** Players with 500+ minutes that season, or 40+ games where minutes weren't recorded.
2. **Era average and spread.** The peers' minutes-weighted mean and standard deviation, computed only over games where the stat was recorded. A missing value is never read as zero. (In the database a zero in minutes means "not recorded", and the other stats use null.)
3. **The player's _z_.** Their distance from the era average in standard deviations, minutes-weighted across the window, over their own recorded games.

The engine treats _z_ = 0 as an average player in any era. This is the main judgment call in the model: v1 doesn't mark down earlier eras for a smaller talent pool, or mark down later ones for anything else. The PRD lists a v2 slider for people who want to argue the point.

**Bodies stay absolute.** Height, weight, wingspan and reach are used as measured. Listed heights carry one known bias: until 2019-20, many teams listed heights in shoes, often rounded up, and the league then required measured barefoot heights. v1 uses heights as listed in the database and uses a combine barefoot measurement where one is curated.

### Three-point shooting

- **From 1979-80 on:** the player's 3P% is pulled toward the 3P% their FT% predicts, by an amount that shrinks as attempts grow: (3PM + _k_ × predicted) / (3PA + _k_), _k_ about 300 attempts (_start_, fitted on 1983–2025). Then _z_ against the season's peers.
- **Before 1979-80 there was no line, so there are no attempts.** The three rating is the FT%-predicted 3P% alone, tagged `imputed`, with the fit's error as its `sd`. In practice that's the FT% _z_ scaled down by how well FT% predicts 3P%. The player's three share in `shotMix` is curated low (long set shots count) and tagged.

### How missing stats are filled

- **Imputation model.** For each stat with gaps (steals, blocks, turnovers, the rebound split, minutes-based rates, 3P%), a model predicts its _z_ from what every era recorded: points, FT%, FT rate, FG% where recorded, rebounds and assists where recorded, fouls, height, weight and position. It's fitted on 1983–2025 player windows with nothing missing. Its held-out error (5 folds, grouped by player) becomes the `sd` for imputed values. Since ADR-016 the model is ridge, corrected by the average of nearest neighbors (k = 30) and boosted trees fitted to ridge's residuals. The correction fades out for player-seasons far from any modern one (past the 90th–99th percentile of distance to their 30 nearest neighbors), so Russell and Wilt keep the line. Seasons the model trained on get out-of-fold predictions.
- **Athletic ratings for players who aren't featured** are imputed the same way from stats and size, fitted on the ~100 curated players, so their ranges are wide. Wingspan is height plus the average gap for the position from combine data.
- **Partial coverage blends measured and imputed.** _z_ = _w_ × measured + (1 − _w_) × imputed, with _w_ = _n_ / (_n_ + _k_). _n_ counts the evidence (games for rates, attempts for shooting percentages), and _k_ is the amount of evidence at which a stat is half signal, from split-half reliability on 1996–2025 players (_start_: blocks 15 games, steals 25, rebound split 15, turnovers 30, 2P% 300 attempts, FT% 150 attempts). The `sd` combines the measured part's sampling error and the imputation's error, weighted the same way.
- **The backcast test.** To see how well this works where it matters, hide steals, blocks, turnovers and the rebound split for 1983–1990 players, impute them from a fit on 1991 on, and compare with the real values. The truth lands within ±1 `sd` 67–81% of the time (target 68%): [validation eval](../evals/gameto11-validation.md).

### How much the database recorded, by era

Share of regular-season player-games with each stat recorded, from the NBA Analytics snapshot (checked 2026-12-08). Points, made field goals and made free throws are recorded in every game in every era.

| Seasons            | FT att. | FG att. | Minutes | Rebounds | Assists | Off./def. split | Steals | Blocks | Turnovers | 3-pt att. |
| ------------------ | ------- | ------- | ------- | -------- | ------- | --------------- | ------ | ------ | --------- | --------- |
| 1946-47 to 1950-51 | 92%     | 9%      | 0%      | 1%       | 6%      | 0%              | 0%     | 0%     | 0%        | no line   |
| 1951-52 to 1961-62 | 100%    | 44%     | 20%     | 40%      | 31%     | 0%              | 0%     | 0%     | 0%        | no line   |
| 1962-63 to 1972-73 | 100%    | 89%     | 73%     | 90%      | 82%     | 0%              | 0%     | 0%     | 0%        | no line   |
| 1973-74 to 1978-79 | 100%    | 97%     | 94%     | 98%      | 97%     | 50%             | 59%    | 62%    | 21%       | no line   |
| 1979-80 to 1982-83 | 100%    | 99%     | 99%     | 99%      | 99%     | 56%             | 69%    | 83%    | 68%       | 88%       |
| 1983-84 to 2025-26 | 100%    | 100%    | 100%    | 100%     | 100%    | 100%            | 100%   | 100%   | 100%      | 100%      |

Coverage also varies by player within an era. Rebounds are recorded in 8% of George Mikan's games in this database, and minutes in 4%. Wilt Chamberlain's games are 96–100% covered for points, shots, rebounds, assists and minutes. That's why the confidence tag is worked out per player, not per season.

### Confidence tags

| Tag           | Rule                                                                                                                          | Card says (example)                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Solid**     | Every rating has _w_ ≥ 0.8, and height and weight are `db`. (Wingspan and athletic estimates show in the data range instead.) | "Data: solid."                                                        |
| **Some gaps** | At least one rating has _w_ < 0.8 or a body field is estimated, but `finishing`, `midrange`, height and weight are measured.  | "Data: some gaps. Steals and blocks weren't recorded before 1973-74." |
| **Thin**      | `finishing` or `midrange` has _w_ < 0.5, or three or more ratings are mostly imputed.                                         | "Data: thin. 1950s box scores rarely recorded rebounds or minutes."   |

A tag belongs to a window, so a player's peak and career can differ. A matchup takes the weaker of its two tags. The [data range](#data-range) shows what the tag means in win probability.

## 5. One possession

### Moves

| Move       | Zone           | Points | Skill used                            | Size matters through                                    |
| ---------- | -------------- | ------ | ------------------------------------- | ------------------------------------------------------- |
| `drive`    | at the rim     | 1      | `finishing`                           | Reach and leap, both sides; blocks                      |
| `post`     | low post       | 1      | `finishing`, strength                 | Height, weight and strength edge; blocks                |
| `floater`  | short          | 1      | average of `finishing` and `midrange` | A little reach                                          |
| `pullup`   | midrange       | 1      | `midrange`, `creation`                | A little reach                                          |
| `fadeaway` | midrange       | 1      | `midrange`, `creation`                | Less reach than a pull-up (the fade beats it)           |
| `three`    | beyond the arc | 2      | `three`, `creation`                   | A little reach                                          |
| `putback`  | at the rim     | 1      | `finishing`                           | Reach and leap; blocks. Only after an offensive rebound |

`shotMix` maps to moves as rim → `drive`, post → `post`, floater → `floater`, mid → `pullup` and `fadeaway` (70/30 unless a signature move says otherwise), three → `three`.

### Steps

Each step is one seeded roll, written to the event log with the probability behind it. O is the player with the ball, D the defender.

1. **Check** (or **clear** after a change of possession).
2. **Turnover.** logit _p_ = logit(0.08) − 0.30 × `ballSecurity`(O) + 0.20 × `hands`(D) + 0.15 × (lateral quickness D − first step O) / 10. A turnover flips the ball, and the new offense clears.
3. **Move choice.** Each move's weight is its `shotMix` share × (1 + 0.5 for a signature move) × a matchup lean, then the weights are scaled to sum to 1. The lean is exp(0.3 × edge), held between 0.67 and 1.5, so players use what works without abandoning their game. The edge for `drive` is first step O − lateral quickness D (in tens of points). For `post` it's (height edge / 2) + (weight edge / 20). For jumpers it's the shooter's skill on that move minus the defender's reach edge / 4. The floater has no lean.
4. **Separation.** How open the shot is: open, contested or smothered, from an ordered logit on _q_ = 0.35 × (first step O − lateral quickness D) / 10 + 0.20 × `creation`(O) − 0.25 × `onBallDefense`(D) − 0.05 × (reach D − reach O). The quickness term applies to drives, pull-ups, threes and floaters. Cut points are set so an average pair is open 30%, contested 50% and smothered 20% of the time (_start_). Putbacks skip this step.
5. **Block.** For drives, post-ups, floaters and putbacks (jumpers at a tenth of the rate): logit _p_ = logit(base) + 0.35 × `rimProtection`(D) + 0.06 × leap edge D, in inches + level (smothered +0.4, open −0.6). Leap edge = reach difference + 0.15 × vertical difference. Base: drive 0.08, post 0.07, floater 0.05, putback 0.10. A block is a miss that the defender is likelier to rebound.
6. **Make.** logit _p_ = logit(base for the move) + 0.30 × skill + level + size + 0.25 for a signature move + 0.10 × `creation` on jumpers. Held between 3% and 97%.
   - Base, for an average pair on a contested shot (_start_): drive 55%, post 48%, floater 42%, pull-up 40%, fadeaway 37%, three 33%, putback 58%.
   - Level: open +0.35, contested 0, smothered −0.45 (logits). That puts open and smothered jumpers 17 to 19 points apart for an average shooter. The gap gets checked against public shot-tracking splits by defender distance.
   - Size: drives and putbacks −0.04 per inch of the defender's leap edge; post-ups +0.05 per inch of height edge, +0.10 per 10 lb of weight edge and +0.10 per 10 points of strength edge; floaters −0.02 per inch; pull-ups and threes −0.01 per inch of reach edge; fadeaways −0.005.
7. **Foul.** Rolled on every attempt: logit _p_ = logit(base) + 0.25 × `foulDraw`(O) + 0.15 × `foulProne`(D). Base: drive, post and putback 10%, floater 4%, jumpers 2%. On a miss, the offense keeps the ball and checks. On a make, the basket counts.
8. **Rebound** on a miss. logit _p_(offense) = logit(base) + 0.30 × (`offReb` O − `defReb` D) + 0.04 × leap edge O, in inches. Base: rim misses 30%, floaters 25%, midrange 22%, threes 25% (long rebounds), blocked shots 20%. An offensive rebound at the rim becomes a putback 60% of the time; otherwise the offense goes back to step 3 without a check. A defensive rebound flips the ball.

Every number above lives in one versioned parameter file in the engine, each with a line on where it came from. Changing any of them bumps the model version.

**Calibrated in model 0.3.0** ([`docs/evals/gameto11-v0.md`](../evals/gameto11-v0.md)). The steps above show the start values; calibration replaced these. Step 2 quickness 0.15 → 0.05. Step 3: the jumper lean drops the shooter's own skill, since his shot mix already shows it. Step 4 quickness 0.35 → 0.15, `creation` 0.20 → 0.10. Step 6 skill 0.30 → 0.45, `creation` on jumpers 0.10 → 0, post base 48% → 50%.

**Changed in model 0.4.0** (review: "Shaq wouldn't beat Tatum 100 times in a row"). Results in [`docs/evals/gameto11-v0.md`](../evals/gameto11-v0.md).

- **Edges are measured from the usual opponent.** A rating describes a player against the opponents he usually faced, so his own size was counted twice: once in the rating, again in every edge. Now each edge is only how this opponent differs from the usual one (`opponent`). A make roll compares the defender with the shooter's usual defender; a block roll compares the shooter with the blocker's usual shooter; separation, turnovers and rebounds take the average of the two views.
- **Move choice leans on what works.** A player's shot mix is what he chose against his usual defender. Against this one, each move's weight is multiplied by (its value against this defender ÷ its value against the usual one), held between 0.67 and 1.5. The hand-written edges of step 3 are gone. Against his usual defender a player plays his real mix exactly (C3).
- **Ball handling.** Every possession starts at the check, so every move starts off the dribble. Below an average handle (50), each 10 points adds 0.4 to the turnover logit and takes 0.8 off separation, on every move: a post-up starts at the check, 20 feet out, so the back-down is all dribbling. Above it, each 10 points is worth only 0.05 and 0.03: an average handle is enough.
- **Defenders sag off poor shooters.** Jumper threat is the better of `midrange` and `three`, capped at ±2. Separation on drives and floaters moves by 0.3 × threat, and on jumpers by the opposite. Post-ups aren't affected.
- **A smothered drive or post-up needs touch.** It never gets all the way to the rim, so it uses the average of `finishing` and `midrange`, like a floater.
- **Estimated athleticism counts how good a player was.** The imputed first step, lateral quickness, vertical, strength and handle each add 9 × _z_(Game Score per 36). Without it, the 15 hand-rated stars sat 19–26 points above the formula on every rating; with it, 2–3 (fitted on them, Scalabrine left out).
- **Weights.** Step 2 handle (above). Step 4 quickness 0.15 → 0.10, `creation` 0.10 → 0.07, reach 0.05 → 0.03. Step 6 skill 0.45 → 0.33 (C2, level), rim leap 0.04 → 0.02, post size halved (height 0.03, weight 0.05, strength 0.05). Step 7 `foulDraw` 0.25 → 0.15: free-throw rate counts intentional fouls on poor free-throw shooters, and a foul here only gives the ball back.

**Changed in model 0.5.0** (third review: "Shaq should win only 75% vs Tatum. Super stars should always win some games").

- **Game-day form.** At the start of each game, each player draws one number from a normal with standard deviation 0.6 logits, from the game stream (possession 0, two uniforms per side). It is added to every one of his make chances for the whole game, held in the usual bounds. Judgment, set with C8. C1–C5 read the chances before form.

**Model 0.7.0** ([ADR-014](../adr/014-gameto11-speed-and-self-creation.md)). Review: "We're underrating speed/shiftiness. SGA losing 66/100 to KAT is wild."

- **Speed beats size when the defender is beaten.** On an open shot, only 30% of the defender's size edge reaches it: height, reach and leap on the make (step 6) and leap on the block (step 5). A bigger shooter keeps all of his own edge.
- **Self-creation.** Every shot but a putback gets +0.22 × max(0, `creation`). 1-on-1 has no assists, so every shot is self-created, and a real shooting percentage was earned at the player's own usage. A low-usage player loses nothing: he may not have been asked. C2 reads shooting before this step, as C1–C5 read it before form.
- **Weights.** Step 4 quickness 0.10 → 0.17 (about the most C2 allows), handle above average 0.03 → 0.12. Step 8 rebounding skill 0.3 → 0.2: real rebound rates are partly role, and 1-on-1 has no roles. The intangibles are up 40%, fight on defense 60% ([Intangibles](#intangibles)).

**Model 0.8.0** ([ADR-015](../adr/015-gameto11-height.md)). Review: "We're giving too much weight to height." Height enters six ways. The two that real data backs stay: blocks (C4) and reach in separation (cutting it fails C2). The rest change:

- **Rebounds are measured from the whole league.** A real rebound rate was earned against everyone crashing the glass, so a center's height was in his rating once and in the edge again. The leap edge on a rebound is now each player against his era's average body across every position (`field`), not the usual opponent at his position.
- **Halved:** the defender's leap at the rim (step 6, 0.02 → 0.01 per inch) and his reach on jumpers and floaters. Real defenses hunt bigs on switches because they don't stop guards one-on-one.
- **Doubled back:** weight and strength in post-ups (0.05 → 0.10). A post-up is power more than length, which keeps Shaq beating Tatum about two times in three (C8).
- **Positions the height contradicts are fixed.** The database lists 100 players wrong, among them Dikembe Mutombo (7'2"), Vlade Divac, Alonzo Mourning and Kevin Garnett as guards. A guard's label made a 7-footer's usual opponent a guard, so every edge against a real big looked like a mismatch. A guard 6'9" or taller, or a center 6'4" or shorter, now goes by height.
- **Kevin Garnett is hand-rated** like the other featured players (review: "LeBron beating KG 77% of the time... What are we missing?"). His 12 All-Defensive teams and Defensive Player of the Year now count toward his defense, his elbow turnaround jumper is his signature move, and his athletic ratings are scouted rather than estimated. His clutch rating goes from 50 to 70. LeBron vs Garnett: 77% → 65%.

### Scalabrine

**Brian Scalabrine almost always wins, and nothing says why.** Decision (Dan, 2026-12-09): no named factor, no tag, no line from Gus, no row on the scorecard. He's just good.

- His curated profile is elite: first step, lateral quickness, vertical and strength are all 99 (`curated-est`, with the owner's call as the source).
- `skillBoost` in the export: 4.5 standard deviations, added to each of his skill ratings when the engine builds his profile (`fromExport`), and taken off `foulProne`. His measured z-scores stay as measured in the export. No one else has a boost, and a test checks that.
- The engine has no special case. The model plays him like anyone else, so the "why" credits ordinary edges (shooting touch, defense, quickness).
- Tuned so he wins at least 90% against every featured player, peak and career (C7). Shaq, the hardest matchup (weight and height on post-ups), is about 93%, and most are over 99%. Raised from 4.0 when calibration (model 0.3.0) cut the weight of quickness. The old 97% ceiling is dropped: a skill boost can't hold every matchup in a narrow band.
- Scalabrine against Scalabrine: both boosted, so it's 50-50.

### Intangibles

**Model 0.6.0** ([ADR-013](../adr/013-gameto11-intangibles.md)). Three curated ratings, 0–100 on one all-time scale, where 50 is a typical NBA player. Each becomes a lift, _m_ = (rating − 50) / 50, from −1 to +1. They only move make chances, in logits, added to game-day form, and only in their own moments. Two typical players play exactly the games they did before.

- **Competitiveness**, when a player trails by _d_: his shots get +0.42 × _m_ × min(_d_, 4) / 4, and the leader's shots against him get −0.97 × _m_ × min(_d_, 4) / 4 (0.30 and 0.60 before model 0.7.0). The leader's own competitiveness does nothing while he leads. The defensive half is the bigger one because most 11-0 games are runs where the loser never gets the ball back.
- **On the line**: the leader has 8 or more and the margin is 2 or less.
  - **Clutch:** the shooter's shots get +0.49 × _m_ (0.35 before 0.7.0).
  - **Aura:** the shooter's shots get −0.35 × the defender's _m_ (0.25 before 0.7.0).
- Under 50 works the other way: a shaky closer misses more late.
- The strengths are judgment, set with C10–C13. How they were chosen: [eval](../evals/gameto11-intangibles.md).

The ratings come from `data/gameto11/mental.csv`: one row per player with a note in my own words and the sources behind it (Simmons's _The Book of Basketball_, Bleacher Report's clutch, intimidating and intense lists, Fadeaway World's greatest competitors, the NBA's Clutch Player of the Year, each player's playoff record, and the database's playoff shooting change as a soft cross-check). Every legend and featured player has a row; a pipeline test checks it.

## 6. Calibration

No one has played 1-on-1 games between NBA players under recorded conditions, so the model can't be fitted to the thing it predicts. Instead its parameters are tuned until the simulation reproduces things real box scores do show. A coordinate search over the _start_ values minimizes the misses on these targets. Results go in `docs/evals/gameto11-v0.md`.

These targets pin down the model at a few reference points. Everywhere else, the model says what happens: a great scorer against a weak defender scores far more often than C1's average, and that's the point.

| Target                       | What has to hold                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **C1. Average vs average**   | Two average players of the same position score on 42–48% of possessions. That's roughly the share of isolation plays that score in real games, to be checked against published play-type numbers.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **C2. Efficiency order**     | Against the usual opponent (the average defender of the same era and position), simulated points per shot (as 2s and 3s) rank like real era-relative effective FG % (Spearman 0.65 or better for featured players; 0.64 for all, since model 0.8.0 gave 100 mislabeled players their real positions, 0.652 → 0.646), with ball handling held at average: no box score measures it. And the level (model 0.4.0): across players, simulated eFG % rises less than one point per point of real eFG %, and no featured player runs more than 20 points ahead of his real eFG %. The game has no free throws: not TS %. |
| **C3. Shot mix**             | Against the usual opponent, move shares match `shotMix` (signature moves aside). Exact since model 0.4.0, when the lean became a ratio against that opponent.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **C4. Size**                 | Simulated blocks per rim attempt rise with the defender's reach edge, and the slope has the same sign and rough size as the real link between height and block rate in the database.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **C5. Ball security**        | Simulated turnovers per possession against the usual opponent rank like real turnover ratios (Spearman 0.7 or better), with ball handling held at average, as in C2.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **C6. Isolation check**      | Optional. For players since 2015-16, simulated efficiency against an average defender is compared with NBA.com's published isolation points per possession, if that source can be read. Reported, not required.                                                                                                                                                                                                                                                                                                                                                                                                    |
| **C7. Scalabrine**           | Brian Scalabrine wins at least 90% against every featured player, peak and career. Tuned last, after C1–C5, through his curated profile only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **C8. Matchups people know** | Model 0.5.0. Peak Shaq beats peak Tatum more than 65% (70% before 0.7.0) and less than 80% of the time: he can't dribble or shoot away from the rim, so a skilled wing wins some (third review: "Shaq should win only 75% vs Tatum").                                                                                                                                                                                                                                                                                                                                                                              |
| **C9. Every star wins some** | Model 0.5.0. In every pair of featured players, peak against peak, the underdog wins at least one game in seven (six before 0.7.0) (third review: "Super stars should always win some games"). A pair under 0.17 in 1,000 games is recounted over 10,000 (ADR-016).                                                                                                                                                                                                                                                                                                                                                |
| **C10. Fight, not upsets**   | Model 0.6.0. A player one standard deviation better at shooting shuts out a typical player with 99 competitiveness at most 60% as often as a plain typical one, gives up more points to him, and still wins more than half.                                                                                                                                                                                                                                                                                                                                                                                        |
| **C11. Skill decides**       | Model 0.6.0. A typical player with 99s in all three intangibles beats his typical twin 58–72% (58–68% before 0.7.0) of the time, and loses to a much better player (+2 in finishing, midrange and three, +1 creation) more than 55% of the time.                                                                                                                                                                                                                                                                                                                                                                   |
| **C12. LeBron vs Garnett**   | Model 0.6.0. Peak LeBron beats peak Garnett more than 60% of the time but shuts him out less than 3% (2.5% before 0.7.0) of the time, under half as often as with no intangibles (review of 0.5.0: "LeBron should beat KG, but probably never 11-0").                                                                                                                                                                                                                                                                                                                                                              |
| **C13. Speed counts**        | Model 0.7.0. Peak Gilgeous-Alexander beats peak Towns 52–65% of the time (review of 0.6.0: "SGA losing 66/100 to KAT is wild"; then "the answer needs to be kinda both"). Was 34%.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **C14. Height alone**        | Model 0.8.0. Today's average guard's body beats today's average center's more than a third and under half of the time, averaged over three seeds, with the same athleticism and skills (review of 0.7.0: "we're giving too much weight to height"). Was 33%. The bar was 35% until fixing 108 position labels made the average center 0.8" taller (ADR-016).                                                                                                                                                                                                                                                       |

### Checks against what the model never saw (ADR-016)

C1–C14 are targets the weights were tuned toward. These aren't, and the model never uses them. `pipelines/nba/gameto11_validate.py` writes `data/gameto11/validation.json`, which the app doesn't load. `src/validation.test.ts` runs the checks. Results: [validation eval](../evals/gameto11-validation.md).

| Check                | What has to hold                                                                                                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **V1. Hall of Fame** | Each player's strength (log-odds of beating the typical player of his era and position, intangibles set to typical) separates Hall of Famers from the rest with an AUC above 0.85 in every debut era, and before 1974 within 0.02 of peak Game Score's. |
| **V2. Comps**        | A player's strength tracks the average of his 5 nearest neighbors' (peak ratings and size against his era): Spearman above 0.8.                                                                                                                         |
| **V3. Player types** | Four k-means types (shot-makers, rim bigs, attacking guards, all-around frontcourt). Matched on strength, no type beats another two games in three.                                                                                                     |

Two learned pieces feed the export: the imputation correction (section 4) and a position classifier. The classifier is a logistic regression trained on the database's own labels, with out-of-fold probabilities. Where the height rule kept a label and the classifier gives it under 5%, the export takes the classifier's pick (8 players).

### How tightly the targets hold each weight (ADR-017)

The weights were set by hand sweeps. `src/sensitivity.test.ts` scores every target above under any setting, and two analyses use it: a Morris screen (each weight alone, 0.5× to 1.5×) and 512 Latin hypercube draws (all 30 at once, 0.75× to 1.25×). `pipelines/nba/gameto11_sensitivity.py` summarizes them into `data/gameto11/sensitivity.json`, which the app doesn't load. Results: [sensitivity eval](../evals/gameto11-sensitivity.md).

- **Pinned** (a target moves half its scale or more per step; the targets decide them): shooting skill, fight on defense, weak handle on turnovers and on getting open, game-day form, the proven shot-maker bonus, clutch, rim protection, signature move (how well), rebounding skill, ball security, aura, quickness on turnovers.
- **Nudged** (a fifth to half a scale): fight on offense, post weight and strength, quickness on getting open, leap on blocks and rebounds, signature move (how often), reach, on-ball defense, strong handle on getting open.
- **Free** (under a fifth of a scale on every target, so still judgment): leap at the rim, strong handle on turnovers, sagging off a non-shooter, post height, shot creation on getting open, size on open shots, drawing fouls.

Model 0.8.0 passed everything with little room: the least margin was 0.01 of a scale (C10, C2). A two-weight change would raise it to 0.08 (proposed as 0.9.0 in #144, not merged). Only 25 of the 512 draws pass every target. The Hall of Fame check (V1) stays within 0.857–0.883 over all of them.

## 7. Win probability

- **10,000 games per matchup, in a Web Worker,** half with each player starting with the ball. The headline number averages the two, so it answers "who's better" without depending on who was picked first.
- **What the first ball is worth** comes free from the same runs: the first player's win probability when starting, minus when not. The result screen shows it ("Having the ball first was worth 6 points here.").
- **A fixed seed per matchup.** It's a hash of the model version, the data version, the two slugs in alphabetical order and their windows (peak or career). It's independent of the seed in the link. So the win probability is the same on every visit, and Jordan vs LeBron is exactly 100% minus LeBron vs Jordan.
- **Output:** the headline win probability with its sampling band (about ±1 point at 10,000 games), the first-ball effect, the average final score, how often each player wins 11–0, possessions per game, and each player's make rate by move. That last one backs lines like "Makes 58% of drives against this defender."
- **Upsets.** The game on screen always has the first player picked starting, so an upset is judged against the chances with that same start. Under 40% reads "Upset", under 20% "Stunner".

### Data range

The sampling band only covers luck. The data range covers what we don't know about the players. Run 20 versions of the matchup, each drawing every uncertain field from its value and `sd`, 1,000 games each, with the same 1,000 game seeds in every version so the spread reflects the data, not luck. Report the 10th to 90th percentile of the 20 win probabilities: "Jordan 63% (range 58–68%)". A solid-data matchup shows a narrow range (about ±2 points, most of it the 1,000-game noise). A thin-data one shows a wide range, which is the point.

### Warm-up and speed

The PRD's warm-up shows the engine's real stages, each with a progress bar fed by the worker:

| Warm-up step | Engine stage                                | Games      |
| ------------ | ------------------------------------------- | ---------- |
| Lacing up    | Load both profiles                          | none       |
| Stretching   | Win probability                             | 10,000     |
| Shootaround  | The "why" (baseline, 16 groups, all evened) | 18 × 5,000 |
| Film study   | Data range                                  | 20 × 1,000 |

About 120,000 games in all, within the PRD's 8-second budget on a mid-range phone. If it runs long on slow phones, the "why" and the range drop to fewer games before the win probability does, and the eval reports the noise that costs. "Run it back" reuses every result, so it starts at once. The featured matchups on the start screen are computed at build time.

## 8. The "why": factor ablation

**The idea:** a factor matters as much as the win probability moves when you take it away. "Take it away" means give both players the same value, their average, so the gap disappears but the matchup stays realistic.

| Factor group      | What gets evened out                                                        |
| ----------------- | --------------------------------------------------------------------------- |
| Size and length   | Height, wingspan and standing reach, moved together so bodies stay possible |
| Strength          | Weight and strength                                                         |
| Quickness         | First step and lateral quickness                                            |
| Bounce            | Vertical                                                                    |
| Finishing         | `finishing`, `foulDraw` (getting to the rim draws the fouls)                |
| Shooting touch    | `midrange`                                                                  |
| Three-point range | `three`                                                                     |
| Shot creation     | `creation`                                                                  |
| Ball security     | `ballSecurity`                                                              |
| Rebounding        | `offReb`, `defReb`                                                          |
| Defense           | `onBallDefense`, `hands`, `rimProtection`, `foulProne`                      |
| Signature moves   | Both players lose their signature boosts                                    |
| Competitiveness   | Competitiveness (model 0.6.0)                                               |
| Clutch            | Clutch                                                                      |
| Aura              | Aura                                                                        |

Shot mix is style, not ability, so it's never evened out and never credited. Who starts with the ball isn't a factor either; its effect is reported on its own ([section 7](#7-win-probability)).

**Method:**

1. Run the baseline: 5,000 games with the real profiles, half with each player starting, giving _p_₀.
2. For each group, run the same 5,000 games with that group evened out, giving _p_g. The effect is _p_₀ − _p_g: the points of win probability that factor is worth to the first player. Positive favors the first player, negative the second.
3. **Common random numbers.** Each roll draws from a stream keyed by (game seed, possession, attempt within the possession, roll type). So evening out one factor changes only the rolls that factor touches, and the effects need far fewer games. Over 12 seeds, an effect's standard deviation was about 0.9 points at 2,000 games and 0.5 at 5,000, so the app plays 5,000.
4. **Run everything evened at once** too (styles kept), giving _p_all. The leftover, (_p_₀ − _p_all) − the sum of the effects, is what the factors do together. Effects overlap: size helps blocks, and blocks help rebounds.

**On screen:** the top three effects by size ("Quickness: Jordan +9"). If all three favor one player, the other player's two biggest (a point or more) follow, so a close matchup never shows one side only. When the leftover isn't zero, a note says how much the edges overlap or compound. If everything evened still leaves a player 3 points or more from even, a line says so and names the cause: shot choice and the eras their stats come from. The reason line names the favorite's biggest edge, or in a coin flip, the biggest edge on each side.

**Why not Shapley values?** They split shared credit fairly but need far more runs (every combination of groups). v1 uses one-at-a-time evening out and shows the leftover honestly. If the eval finds the leftover over 5 points in more than a quarter of a benchmark set of matchups, v2 adds sampled Shapley values.

## 9. Seeded event log

The event log is the single record of a game. The engine writes it. The animation, the play-by-play, the scoreboard, the shot chart and the box score all read it. The UI has no randomness and makes no decisions.

### Two random streams

- **Game stream:** every outcome (turnovers, moves, separation, blocks, makes, fouls, rebounds), keyed as in [section 8](#8-the-why-factor-ablation). Each roll is a 32-bit hash of its key (a counter-based generator), so no roll depends on the ones before it.
- **Presentation stream:** the Mulberry32 generator in `packages/player-model/src/sim.ts`, with a separate seed derived from the game seed. It picks the commentary line, the spot on the court within the move's zone, and flourishes (a dunk or a layup on a made drive, depending on the player's leap). Changing the line bank or the animations can never change who scores. A test proves it.

### Shape (fictional example)

```json
{
  "modelVersion": "0.1.0",
  "dataVersion": "2026-12-08.3f9a1c",
  "a": { "slug": "example-wing", "window": "peak" },
  "b": { "slug": "example-big", "window": "career" },
  "seed": 42,
  "rules": { "to": 11, "winBy": 2, "cap": 15, "inside": 1, "outside": 2, "firstBall": "a" },
  "events": [
    { "i": 0, "poss": 1, "off": "a", "type": "check", "score": [0, 0] },
    {
      "i": 1,
      "poss": 1,
      "off": "a",
      "type": "move",
      "move": "drive",
      "signature": false,
      "p": 0.34,
      "x": 3.5,
      "y": 4.0,
      "score": [0, 0]
    },
    {
      "i": 2,
      "poss": 1,
      "off": "a",
      "type": "separation",
      "level": "open",
      "p": 0.41,
      "score": [0, 0]
    },
    {
      "i": 3,
      "poss": 1,
      "off": "a",
      "type": "shot",
      "move": "drive",
      "pBlock": 0.05,
      "blocked": false,
      "pFoul": 0.09,
      "foul": false,
      "pMake": 0.64,
      "made": true,
      "pts": 1,
      "score": [1, 0],
      "tags": ["firstScore"]
    }
  ],
  "final": { "winner": "a", "score": [11, 8], "possessions": 31, "safetyStop": false }
}
```

| Event        | When                               | Fields beyond `i`, `poss`, `off`, `score`, `tags`                    |
| ------------ | ---------------------------------- | -------------------------------------------------------------------- |
| `check`      | Start of a possession at the top   | none                                                                 |
| `clear`      | After a defensive rebound or steal | none                                                                 |
| `turnover`   | The ball is lost                   | `kind` (strip, lost handle, travel, charge), `p`                     |
| `move`       | A move is chosen                   | `move`, `signature`, `p`, `x`, `y` (feet from the basket)            |
| `separation` | How open the shot is               | `level`, `p`                                                         |
| `shot`       | The attempt and its result         | `move`, `pBlock`, `blocked`, `pFoul`, `foul`, `pMake`, `made`, `pts` |
| `rebound`    | After a miss                       | `by`, `offensive`, `p`                                               |
| `end`        | Game over                          | `winner`                                                             |

**Tags** are plain facts about the game the engine already knows, so commentary never has to work them out: `firstScore`, `run:N` (N straight points, from 4), `leadChange`, `tied`, `gamePoint`, `winBy2` (past 10–10), `cap` (game ends at 15), `shutoutAlive`, `signature`, `longShot` (made with _p_ under 30%). "Upset" comes from the win probability, so the result screen adds it, not the log.

**Commentary** is a pure function of the log, the line bank and the presentation stream. Each line has an event type, the tags it needs, and placeholders (`{off}`, `{def}`, `{offTeam}`, `{move}`, `{pct}`, `{score}`, `{era}`). Lines use players' names, never pronouns, and never make a player the speaker. Every event type has at least three lines so repeats are rare. No line hints at why Scalabrine wins. The play-by-play shows one line per possession, plus extras on big moments.

**Animation** reads each event's position and type. Each event has a set duration. Skip-to-end just draws the final state, and reduced motion shows the text play-by-play only.

A game is about 30–40 possessions and a few hundred events, a few kilobytes. Logs are never stored: the link recreates them.

## 10. Share links

`https://gameto11.danwatsonlabs.com/?a=jordan&b=lebron&seed=42`, or with a window and version: `…&bw=career&v=0.1-3f9a1c`.

- **`a` and `b`** are slugs. Featured players get a short curated slug (`jordan`, `lebron`). Everyone else gets `first-last`, with the debut season added when two players share a name (`bobby-jones-1974`). Letters, digits and hyphens, lowercase. A slug is never changed or reused. Aliases (`mj`, `michael-jordan`) resolve to the slug. `a` plays on the left and starts with the ball.
- **`aw` and `bw`** are each side's window: `peak` (the default) or `career`. Anything else reads as `peak`.
- **`a` equal to `b`** is allowed: a mirror match, even peak against career.
- **Unknown slug:** the picker opens with that side empty, a "Couldn't find 'xyz'" note and the closest matches.
- **`seed`** is a whole number from 0 to 4,294,967,295. Leading zeros are dropped. Missing, empty, negative, too big or not a whole number: the app picks a random seed and writes it into the address bar (replacing, not adding, a history entry), so whatever game is on screen can always be shared.
- **`v`** is the model version (major.minor) and the first six characters of the data hash. The Share button adds it. If it matches, the game replays exactly. If it's older, the app replays the same matchup and seed on the current model with a note: "This game was first played on an older version of the model." Old engines aren't kept. No `v` means current.
- **"Run it back"** keeps the players and windows and picks a new seed (a new history entry).
- Other parameters are ignored.

## 11. Tests

Tests come before the code they cover, as in the other rules packages. Every fixture uses fictional players, except the Scalabrine target, which is about one real player by design. The real-data calibration runs as a separate, slower suite.

**Engine** (`packages/gameto11-engine`, Vitest)

- **Rules.** The first player picked has the first possession. The game ends exactly when a player reaches 11 with a 2-point lead, or 15. Nothing follows `end`. After a make, the same player has the ball. After a defensive rebound or steal, a `clear` comes before any shot. Threes score 2 and everything else 1. Fouls never flip the ball and never award free throws. The safety stop is never hit across 100,000 random fictional matchups.
- **Determinism.** The same players, windows, seed and versions give a byte-identical log (golden logs for a few fictional matchups). Different seeds give different logs. Swapping the line bank or the animation flourishes changes no outcome field. Evening out a factor leaves every roll it doesn't touch unchanged.
- **Probabilities.** Every probability stays between 0.5% and 97% over many generated profiles, and every make chance between 3% and 97%. (Jumpers are blocked about 1% of the time, so the floor for other chances is lower than for makes.) More skill never lowers a make chance. More defender reach never raises a rim make chance. More defender quickness never makes drives more open. Better ball security never adds turnovers.
- **Symmetry.** The headline win probability for (a, b) is exactly 100% minus (b, a). A mirror match lands at 50% ± 1.5 points. The first-ball effect is the difference between the two starting halves.
- **Sanity matchups.** A 7'2" rim protector against a 5'10" shooter: the shooter makes a lower share at the rim than on jumpers, and the big makes post-ups above the base rate. Two identical bodies, one a +3 _z_ shooter and one a −1 shooter: the shooter wins more than 75%. Two players identical except quickness: the ablation credits quickness with nearly the whole edge, and the leftover is under 1 point. A strong scorer against a weak defender scores on far more than C1's 42–48% of possessions.
- **Scalabrine.** Only his profile has a skill boost, and it lands on every skill rating in the right direction. No commentary line mentions a factor. Scalabrine against Scalabrine is 50% ± 3 points. The real-data suite checks C7: at least 90% against every featured player, peak and career.
- **Ablation.** Effects of untouched groups are near zero. Common random numbers shrink the effects' standard error compared with fresh seeds (the size of the gain goes in the eval).
- **Confidence.** A profile with imputed core ratings is tagged thin. The matchup takes the weaker tag. A thin-data pair gets a wider data range than a solid pair with the same values.
- **Links.** A table of cases: valid, alias, unknown slug, mirror, peak against career, a bad window value, missing seed, `abc`, `-1`, `4294967296`, `042`, `4.2`, old `v`, extra parameters.
- **Event log.** Every event matches the schema. Each event's score equals the points so far. Tags are right on hand-built logs.
- **Commentary.** No line makes a player the speaker. Every event type has at least three lines.
- **Progress.** The worker reports each warm-up stage in order and ends at 100%.
- **Sensitivity harness.** At the shipped settings, the harness that scores every target under any setting (ADR-017) agrees with the real tests.

**Pipeline** (`pipelines/tests/test_gameto11_export.py`, pytest)

- **Era ratings.** In every season, the peers' minutes-weighted mean is about 0 and their spread about 1 for every stat.
- **Coverage.** A zero in minutes and a null steal both count as missing, not as zero. Coverage boundaries match the database's own (`v_stat_first_tracked`).
- **Imputation.** The correction bends ridge's line inside the data and leaves it alone far outside it. A season the model trained on is never shrunk toward a prior that saw it. The backcast on 1983–1990 players (in `gameto11_validate.py`) lands near 68% within ±1 `sd`.
- **Validation helpers.** Three well-separated groups come back as three player types, and a player's comps are his own group, never himself.
- **Sensitivity summary.** A target that depends on one weight is found to depend on it and on no other, and settings inside every band all pass.
- **Three-point shooting.** Low-volume shooters are pulled toward their FT%-predicted 3P%, high-volume shooters barely move, and pre-1979 players get the FT%-predicted value with its `sd`.
- **Windows.** Peak picks the best three-season stretch. Career weights every qualifying season by minutes. Both handle short careers, short seasons and seasons under 40 games.
- **Teams.** Each window's team is the one with the most games in it. Names, cities and colors come from the franchise-history table for those seasons (a moved franchise shows its old name). Every franchise-season in the database has a row in the table.
- **Curated files.** Every row has a source. Each shot mix sums to 1, and the three share is within 0.02 of the database's 3PA/FGA where threes were recorded. Move labels come from the fixed list. Values are in range. `skillBoost` is set on one profile only.
- **Export.** The output is byte-identical across runs and carries `asOf` and SHA-256, like the other `data/nba` exports.

**App** (`apps/gameto11`)

- A whole game renders from a log fixture alone, with no engine call.
- Search finds players by name and by team, and the era and position filters narrow it.
- Reduced motion shows the text play-by-play only.
- A share link opened fresh shows the same final score and events.
- Jersey text meets AA contrast on every team's colors.
- Checked at 375px, with the play-by-play in a polite live region.

## 12. Decisions

The product's decisions are in the [PRD](../prd/gameto11.md#decided-2026-12-08). M21–M24 are my defaults, which Dan approved on 2026-12-08.

### Decided (2026-12-08)

| #   | Decision                                                                                                                                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | Era-relative skills, absolute bodies.                                                                                                                                                           |
| M2  | No era-strength adjustment in v1. An average player in 1955 counts the same as an average player in 2025.                                                                                       |
| M3  | Peak is the best three straight seasons with 40+ games, by era-relative Game Score. Career is every qualifying season (Dan's answer to P3). Regular season only.                                |
| M4  | **Game rules:** 1s and 2s, to 11, win by 2, ends at 15, no free throws. **The first player picked starts with the ball** (Dan).                                                                 |
| M5  | Everyone plays with the arc. Players from before 1979-80 take few deep shots (curated), and their deep-shot skill comes from FT%.                                                               |
| M6  | Players lean toward their edges, held between two-thirds and one and a half times a move's usual share.                                                                                         |
| M7  | No hot hand. Each shot is independent of the last. Commentary can still call a streak.                                                                                                          |
| M8  | No fatigue, shot clock or out of bounds.                                                                                                                                                        |
| M9  | **C1 (42–48%) is a reference point for two average players only.** Mismatches score whatever the model says: LeBron against a weak guard scores far more (Dan).                                 |
| M10 | Calibrated, not fitted. Base rates, contest effects and size effects are tuned to the targets in section 6, because no 1-on-1 data exists. The app says so.                                     |
| M11 | Athletic ratings on one all-time 0–100 scale, with combine numbers from 2000 on and cited reports or tagged estimates before. I draft them; Dan reviews.                                        |
| M12 | Heights as listed, with no shoe adjustment, using a curated barefoot measurement where there is one. One weight per career.                                                                     |
| M13 | The database only, in v1. Add a second source later if too many featured legends come out "thin".                                                                                               |
| M14 | About 100 featured players fully curated. The other ~2,000 get imputed athletic ratings and wingspan, no signature moves, and a tag that says so.                                               |
| M15 | Defensive awards are used only as a prior for on-ball defense.                                                                                                                                  |
| M16 | **Slower is fine if it's better** (Dan's answer to P11): about 60,000 games per matchup behind the warm-up, within 8 seconds on a mid-range phone.                                              |
| M17 | Effects under 2 points read "about even". A leftover over 5 points gets a note. Upset under 40%, stunner under 20%.                                                                             |
| M18 | Old links replay on the current model with a note, rather than keeping old engines.                                                                                                             |
| M19 | Slugs: short curated slugs for featured players, `first-last` for the rest, debut season added on a clash, never reused.                                                                        |
| M20 | Merged into the PRD's P9 (completed seasons only).                                                                                                                                              |
| —   | **New: Scalabrine** (Dan): Brian Scalabrine almost always wins, comically, even against Jordan, LeBron and Wilt. Never stated: he's just good.                                                  |
| M21 | **The headline win probability averages both starting orders**, so it doesn't change with pick order. What the first ball was worth is shown on its own.                                        |
| M22 | **Scalabrine wins at least 90%** against every featured player, peak and career (was 90–97%; see [Scalabrine](#scalabrine)).                                                                    |
| M23 | **Players who aren't featured wear the database's jersey number**, tagged, since it's one number per career and can be wrong for a given team.                                                  |
| M24 | **Career counts every qualifying season**, rookie years and decline included.                                                                                                                   |
| M25 | **Intangibles** (Dan, 2026-12-10): curated competitiveness, clutch and aura for legends and stars; they act only when behind or late and close ([ADR-013](../adr/013-gameto11-intangibles.md)). |
