# Game to 11: model spec

**Status:** Draft, no code yet · **PRD:** [Game to 11](../prd/gameto11.md) · **Data:** [stats source](../data/stats-source.md) · **Engine:** `packages/gameto11-engine` (planned)

## In short

- **Skills are measured against the player's own era. Bodies are measured in inches.** A center who blocked shots at two standard deviations above the league in 1965 gets the same rim-protection rating as one who did it in 2015. But a 6'9" center is still 6'9" against a 7-footer.
- **The game is played one possession at a time.** Each possession asks the same questions in order: is the ball lost, which move, how open, blocked or not, in or out, who gets the rebound.
- **One game for the show, 10,000 for the answer.** The game on screen uses the seed in the link. The win probability comes from 10,000 games on a fixed seed for the matchup, so it doesn't change between visits.
- **The "why" comes from evening things out.** Rerun the games with one factor made equal (both players get the same quickness, say) and see how far the win probability moves.
- **Thin data shows up as a wider range, never as false precision.** Stats that early box scores didn't record are estimated, tagged, and their uncertainty widens the win probability's range.
- **Nothing here is fitted to real 1-on-1 games, because there are none.** The model is calibrated so it reproduces what real box scores do show (see [Calibration](#6-calibration)), and the app says so.

Notation, used throughout: _z_ is an era-relative rating (0 is average for the player's seasons, +1 is one standard deviation better). σ(x) = 1 / (1 + e^−x), and logit is its inverse. Athletic ratings run 0–100; body sizes are in inches and pounds. Every number marked _start_ is a starting value that calibration may change.

## 1. Game rules

| Rule         | v1 default                                                                                                                    |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Scoring      | 1 point inside the arc, 2 beyond it. Everyone plays on a modern court with an arc, whatever their era.                        |
| Target       | First to 11, win by 2. The game ends at 15 no matter the margin.                                                              |
| After a make | Make-it-take-it: the scorer keeps the ball and checks it at the top.                                                          |
| After a stop | A defensive rebound or a steal flips the ball. The new offense must clear it past the arc before scoring (logged as `clear`). |
| Fouls        | No free throws. A foul on a miss gives the ball back to the offense for a new check. A make through contact counts.           |
| Who starts   | Shoot for the ball: both take a long two from the top, round after round, until exactly one makes it. The maker starts.       |
| Not modeled  | Shot clock, out of bounds, timeouts, fatigue, injuries.                                                                       |
| Safety stop  | 400 possessions. If a game ever hits it, the leader wins and the log says so. A test proves real games never come close.      |

A **possession** runs from a check or a clear until the ball changes hands or someone scores. An offensive rebound and putback stay inside the same possession.

## 2. Player profile

### Where each field comes from

| Tag           | Meaning                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db`          | Recorded in the NBA Analytics database (box scores from 1946-47 to 2025-26; see [stats source](../data/stats-source.md)).                               |
| `db-est`      | Computed from the database's box scores by a published formula. Advanced stats before 1996-97 use `estimate_advanced` in `pipelines/nba/espn_feed.py`.  |
| `curated`     | Entered by hand with a cited source (combine measurements, award records, published shot charts).                                                       |
| `curated-est` | Entered by hand as an estimate, with the reasoning written next to it.                                                                                  |
| `imputed`     | Filled by the imputation model ([section 4](#4-era-relative-ratings-and-missing-stats)) because the stat wasn't recorded, or the player isn't featured. |

**Identity**

| Field        | What it is                               | Source                                   | When missing                                                       |
| ------------ | ---------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------ |
| `slug`       | URL key, e.g. `jordan`                   | curated (featured) or generated          | Generated as `first-last` (rules in [section 10](#10-share-links)) |
| `aliases`    | Other URL keys, e.g. `mj`                | curated                                  | None                                                               |
| `dbPlayerId` | Database player id                       | `db`                                     | Not in the pool                                                    |
| `name`       | Display name                             | `db`                                     | n/a                                                                |
| `years`      | First and last season                    | `db`                                     | n/a                                                                |
| `position`   | G, F, C or a pair (G-F, F-C)             | `db` (`v_players.position`)              | Inferred from height and rebounding; 55 players lack it            |
| `window`     | The three seasons the ratings come from  | computed ([section 3](#3-rating-window)) | n/a                                                                |
| `era`        | Era badge for the window's middle season | computed                                 | n/a                                                                |

**Body.** Absolute, never era-relative.

| Field                                                   | What it is                                     | Source                                                                                                | When missing                                                                                    |
| ------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `heightIn`                                              | Height in inches                               | `db` (`v_players.height_inches`), listed height                                                       | `curated` from public records. Mostly players who started before 1950 (up to about 10% of them) |
| `weightLb`                                              | Weight in pounds (one listed value per career) | `db` (`v_players.weight_lbs`)                                                                         | Same as height                                                                                  |
| `wingspanIn`                                            | Fingertip to fingertip                         | `curated` from combine measurements (2000 on) or cited reports                                        | `imputed`: height plus the average wingspan gap for the position, ±2.5 in                       |
| `standingReachIn`                                       | Standing reach                                 | `curated` from combine measurements                                                                   | `imputed` from height and wingspan                                                              |
| `firstStep`, `lateralQuickness`, `vertical`, `strength` | 0–100 on one all-time scale                    | `curated` from combine sprint, lane agility, vertical and bench tests (2000 on); `curated-est` before | `imputed` from stats and size (section 4), with a wide range                                    |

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

| Field                | What it is                                                                                                                                                    | Source                                                          | When missing                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------- |
| `shotMix`            | Shares of rim, post, floater, midrange and three. Sums to 1. The three share is pinned within 0.02 of the database's 3PA/FGA wherever threes were recorded.   | `curated` from published shot charts (1996 on) or `curated-est` | `imputed` from position, height, 3PA rate and FT rate |
| `signatureMoves`     | Up to three, each a move from the fixed list in [section 5](#5-one-possession) with a plain label ("baseline fadeaway"), never a nickname tied to the player. | `curated`                                                       | None. The player uses the plain move list             |
| `allDefense`, `dpoy` | All-Defensive selections (from 1968-69) and Defensive Player of the Year awards (from 1982-83)                                                                | `curated` from public award records                             | 0                                                     |

**Ratings the engine uses.** Built by the export from the fields above. Era-relative _z_ unless noted. The weights are _start_ values, set in calibration.

| Rating             | Built from                                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `finishing`        | 0.7 × _z_(2P%) + 0.3 × _z_(FT rate). FG% stands in for 2P% before 1979-80, when every shot was a two.                   |
| `midrange`         | 0.75 × _z_(FT%) + 0.25 × _z_(2P%). FT% measures touch and is recorded in nearly every game of every era.                |
| `three`            | 3P% pulled toward the 3P% that FT% predicts (see [Three-point shooting](#three-point-shooting)).                        |
| `creation`         | _z_(usage). High-usage players are used to making their own shot, which is all 1-on-1 is.                               |
| `ballSecurity`     | −*z*(turnover ratio).                                                                                                   |
| `offReb`, `defReb` | _z_(offensive rebound %), _z_(defensive rebound %).                                                                     |
| `hands`            | _z_(steals per 36).                                                                                                     |
| `rimProtection`    | _z_(blocks per 36).                                                                                                     |
| `onBallDefense`    | 0.4 × `hands` + 0.3 × lateral quickness (as a _z_ across the pool) + 0.3 × an award prior from `allDefense` and `dpoy`. |
| `foulDraw`         | _z_(FT rate).                                                                                                           |
| `foulProne`        | _z_(fouls per 36).                                                                                                      |

Every rating carries a value, a standard deviation (`sd`, its uncertainty) and a source tag.

### Example profile (fictional)

Per the repo's data-honesty rule, examples are made up.

```json
{
  "slug": "example-wing",
  "aliases": ["ex-wing"],
  "dbPlayerId": null,
  "name": "Example Wing (fictional)",
  "years": [1988, 2001],
  "position": "G-F",
  "window": [1991, 1993],
  "era": "three-point-line",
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
  "coverage": { "fga": 1, "minutes": 1, "oreb": 1, "stl": 1, "blk": 1, "tov": 1, "fg3a": 1 },
  "confidence": "solid",
  "asOf": "2026-12-08",
  "sha256": "…"
}
```

## 3. Rating window

- **A player is rated on their best three consecutive seasons**, by era-relative Game Score per 36 (Hollinger's Game Score, the measure in [ADR-006](../adr/006-player-value-v0.md)). Per game stands in where minutes are recorded in under 80% of the player's games.
- A season counts if the player played at least 40 games (or half the schedule in a short season).
- Game Score terms that weren't recorded that season (steals, blocks, turnovers, the rebound split) are left out, and the _z_ is taken within the season, so seasons on either side of a recording change still compare fairly.
- Fewer than three qualifying seasons: all of them. Ratings inside the window are weighted by minutes (by games where minutes are thin).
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

- **Imputation model.** For each stat with gaps (steals, blocks, turnovers, the rebound split, minutes-based rates, 3P%), a ridge regression predicts its _z_ from what every era recorded: points, FT%, FT rate, FG% where recorded, rebounds and assists where recorded, fouls, height, weight and position. It's fitted on 1983–2025 player windows with nothing missing. Its held-out error (5 folds, grouped by player) becomes the `sd` for imputed values.
- **Athletic ratings for players who aren't featured** are imputed the same way from stats and size, fitted on the ~100 curated players, so their ranges are wide. Wingspan is height plus the average gap for the position from combine data.
- **Partial coverage blends measured and imputed.** _z_ = _w_ × measured + (1 − _w_) × imputed, with _w_ = _n_ / (_n_ + _k_). _n_ counts the evidence (games for rates, attempts for shooting percentages), and _k_ is the amount of evidence at which a stat is half signal, from split-half reliability on 1996–2025 players (_start_: blocks 15 games, steals 25, rebound split 15, turnovers 30, 2P% 300 attempts, FT% 150 attempts). The `sd` combines the measured part's sampling error and the imputation's error, weighted the same way.
- **The backcast test.** To see how well this works where it matters, hide steals, blocks, turnovers and the rebound split for 1983–1990 players, impute them, and compare with the real values. The error and how often the true value falls within ±1 `sd` (it should be about 68%) go in the eval.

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

| Tag           | Rule                                                                                                                         | Card says (example)                                                   |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Solid**     | Every rating has _w_ ≥ 0.8, and every body field is `db` or `curated` with a source.                                         | "Data: solid."                                                        |
| **Some gaps** | At least one rating has _w_ < 0.8 or a body field is estimated, but `finishing`, `midrange`, height and weight are measured. | "Data: some gaps. Steals and blocks weren't recorded before 1973-74." |
| **Thin**      | `finishing` or `midrange` has _w_ < 0.5, or three or more ratings are mostly imputed.                                        | "Data: thin. 1950s box scores rarely recorded rebounds or minutes."   |

A matchup takes the weaker of its two tags. The [data range](#data-range) shows what the tag means in win probability.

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

Each step is one seeded roll, written to the event log with the probability behind it.

1. **Check** (or **clear** after a change of possession).
2. **Turnover.** logit _p_ = logit(0.08) − 0.30 × `ballSecurity`(O) + 0.20 × `hands`(D) + 0.15 × (lateral quickness D − first step O) / 10. A turnover flips the ball, and the new offense clears.
3. **Move choice.** Each move's weight is its `shotMix` share × (1 + 0.5 for a signature move) × a matchup lean, then the weights are scaled to sum to 1. The lean is exp(0.3 × edge), held between 0.67 and 1.5, so players use what works without abandoning their game. The edge for `drive` is first step O − lateral quickness D (in tens of points). For `post` it's (height edge / 2) + (weight edge / 20). For jumpers it's the shooter's skill on that move minus the defender's reach edge / 4. The floater has no lean.
4. **Separation.** How open the shot is: open, contested or smothered, from an ordered logit on _q_ = 0.35 × (first step O − lateral quickness D) / 10 + 0.20 × `creation`(O) − 0.25 × `onBallDefense`(D) − 0.05 × (reach D − reach O). The quickness term applies to drives, pull-ups, threes and floaters. Cut points are set so an average pair is open 30%, contested 50% and smothered 20% of the time (_start_). Putbacks skip this step.
5. **Block.** For drives, post-ups, floaters and putbacks (jumpers at a tenth of the rate): logit _p_ = logit(base) + 0.35 × `rimProtection`(D) + 0.06 × leap edge D, in inches + level (smothered +0.4, open −0.6). Leap edge = reach difference + 0.15 × vertical difference. Base: drive 0.08, post 0.07, floater 0.05, putback 0.10. A block is a miss that the defender is likelier to rebound.
6. **Make.** logit _p_ = logit(base for the move) + 0.30 × skill + level + size + 0.25 for a signature move + 0.10 × `creation` on jumpers. Held between 3% and 97%.
   - Base, for an average pair on a contested shot (_start_): drive 55%, post 48%, floater 42%, pull-up 40%, fadeaway 37%, three 33%, putback 58%.
   - Level: open +0.35, contested 0, smothered −0.45 (logits). That puts open and smothered jumpers 17 to 19 points apart for an average shooter. The gap gets checked against public shot-tracking splits by defender distance.
   - Size: drives and putbacks −0.04 per inch of the defender's leap edge; post-ups +0.05 per inch of height edge, +0.10 per 10 lb of weight edge and +0.10 per 10 points of strength edge; floaters −0.02 per inch; pull-ups and threes −0.01 per inch of reach edge; fadeaways −0.005.
7. **Foul.** Rolled on every attempt: logit _p_ = logit(base) + 0.25 × `foulDraw`(O) + 0.15 × `foulProne`(D). Base: drive and post 10%, floater 4%, jumpers 2%. On a miss, the offense keeps the ball and checks. On a make, the basket counts.
8. **Rebound** on a miss. logit _p_(offense) = logit(base) + 0.30 × (`offReb` O − `defReb` D) + 0.04 × leap edge O, in inches. Base: rim misses 30%, floaters 25%, midrange 22%, threes 25% (long rebounds), blocked shots 20%. An offensive rebound at the rim becomes a putback 60% of the time; otherwise the offense goes back to step 3 without a check. A defensive rebound flips the ball.

Every number above lives in one versioned parameter file in the engine, each with a line on where it came from. Changing any of them bumps the model version.

## 6. Calibration

No one has played 1-on-1 games between NBA players under recorded conditions, so the model can't be fitted to the thing it predicts. Instead its parameters are tuned until the simulation reproduces things real box scores do show. A coordinate search over the _start_ values minimizes the misses on these targets. Results go in `docs/evals/gameto11-v0.md`.

| Target                     | What has to hold                                                                                                                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **C1. Average vs average** | Two average players of the same position score on 42–48% of possessions. That's roughly the share of isolation plays that score in real games, to be checked against published play-type numbers.               |
| **C2. Efficiency order**   | Against an average defender of the same era and position, each featured player's simulated points per shot ranks like their real era-relative true shooting % (Spearman 0.8 or better).                         |
| **C3. Shot mix**           | Against an average defender, each player's simulated move shares stay within 5 points of their `shotMix`. The matchup lean shouldn't move much when there's no edge.                                            |
| **C4. Size**               | Simulated blocks per rim attempt rise with the defender's reach edge, and the slope has the same sign and rough size as the real link between height and block rate in the database.                            |
| **C5. Ball security**      | Simulated turnovers per possession against an average defender rank like real turnover ratios (Spearman 0.7 or better).                                                                                         |
| **C6. Isolation check**    | Optional. For players since 2015-16, simulated efficiency against an average defender is compared with NBA.com's published isolation points per possession, if that source can be read. Reported, not required. |

## 7. Win probability

- **10,000 games per matchup, in a Web Worker.** Each game includes the shoot for the ball, as the real game would.
- **A fixed seed per matchup.** It's a hash of the model version, the data version and the two slugs in alphabetical order, and it's independent of the seed in the link. So the win probability is the same on every visit, and Jordan vs LeBron is exactly 100% minus LeBron vs Jordan.
- **Output:** the first player's win probability with its sampling band (about ±1 point at 10,000 games), the average final score, how often each player wins 11–0, possessions per game, and each player's make rate by move. That last one backs lines like "Makes 58% of drives against this defender."
- **Upsets.** When the game on screen goes to the player with under 40% win probability, the result says "Upset". Under 20%, "Stunner".

### Data range

The sampling band only covers luck. The data range covers what we don't know about the players. Run 20 versions of the matchup, each drawing every uncertain field from its value and `sd`, 500 games each, with the same 500 game seeds in every version so the spread reflects the data, not luck. Report the 10th to 90th percentile of the 20 win probabilities: "Jordan 63% (range 58–68%)". A solid-data matchup shows a narrow range (about ±3 points, most of it the 500-game noise). A thin-data one shows a wide range, which is the point.

**Speed.** About 34,000 games per matchup in total (10,000 for the win probability, 14,000 for the "why", 10,000 for the data range). The win probability shows first, then the "why" and the range fill in. The featured matchups on the start screen are computed at build time. The run counts get tuned in the build to meet the PRD's speed budget.

## 8. The "why": factor ablation

**The idea:** a factor matters as much as the win probability moves when you take it away. "Take it away" means give both players the same value, their average, so the gap disappears but the matchup stays realistic.

| Factor group      | What gets evened out                                                        |
| ----------------- | --------------------------------------------------------------------------- |
| Size and length   | Height, wingspan and standing reach, moved together so bodies stay possible |
| Strength          | Weight and strength                                                         |
| Quickness         | First step and lateral quickness                                            |
| Bounce            | Vertical                                                                    |
| Finishing         | `finishing`                                                                 |
| Shooting touch    | `midrange`                                                                  |
| Three-point range | `three`                                                                     |
| Shot creation     | `creation`                                                                  |
| Ball security     | `ballSecurity`                                                              |
| Rebounding        | `offReb`, `defReb`                                                          |
| Defense           | `onBallDefense`, `hands`, `rimProtection`, `foulProne`                      |
| Signature moves   | Both players lose their signature boosts                                    |

Shot mix is style, not ability, so it's never evened out and never credited.

**Method:**

1. Run the baseline: 1,000 games with the real profiles, giving _p_₀.
2. For each group, run the same 1,000 games with that group evened out, giving _p_g. The effect is _p_₀ − _p_g: the points of win probability that factor is worth to the first player. Positive favors the first player, negative the second.
3. **Common random numbers.** Each roll draws from a stream keyed by (game seed, possession, attempt within the possession, roll type). So evening out one factor changes only the rolls that factor touches, and the effects come out precise from 1,000 games instead of needing far more.
4. **Run everything evened at once** too (styles kept), giving _p_all. The leftover, (_p_₀ − _p_all) − the sum of the effects, is what the factors do together. Effects overlap: size helps blocks, and blocks help rebounds.

**On screen:** the top three effects by size ("Quickness: Jordan +9"), then "Everything else: +2". Effects under 2 points read "about even". When the leftover is over 5 points, a note says "These factors work together; the parts don't add up to the whole." The barstool line comes from a template: "{winner} wins {p} of 100. {top factor} is the difference, worth {x} points. {other player}'s {best counter} gets {y} back."

**Why not Shapley values?** They split shared credit fairly but need far more runs (every combination of groups). v1 uses one-at-a-time evening out and shows the leftover honestly. If the eval finds the leftover over 5 points in more than a quarter of a benchmark set of matchups, v2 adds sampled Shapley values.

## 9. Seeded event log

The event log is the single record of a game. The engine writes it. The animation, the play-by-play, the scoreboard, the shot chart and the box score all read it. The UI has no randomness and makes no decisions.

### Two random streams

- **Game stream:** every outcome (turnovers, moves, separation, blocks, makes, fouls, rebounds), keyed as in [section 8](#8-the-why-factor-ablation). It reuses the Mulberry32 generator in `packages/player-model/src/sim.ts`, seeded per key by a 32-bit hash.
- **Presentation stream:** a separate seed, derived from the game seed, picks the commentary line, the spot on the court within the move's zone, and flourishes (a dunk or a layup on a made drive, depending on the player's leap). Changing the line bank or the animations can never change who scores. A test proves it.

### Shape (fictional example)

```json
{
  "modelVersion": "0.1.0",
  "dataVersion": "2026-12-08.3f9a1c",
  "a": "example-wing",
  "b": "example-big",
  "seed": 42,
  "rules": { "to": 11, "winBy": 2, "cap": 15, "inside": 1, "outside": 2 },
  "events": [
    {
      "i": 0,
      "poss": 0,
      "type": "shootForBall",
      "by": "a",
      "made": true,
      "p": 0.38,
      "score": [0, 0]
    },
    {
      "i": 1,
      "poss": 0,
      "type": "shootForBall",
      "by": "b",
      "made": false,
      "p": 0.31,
      "score": [0, 0]
    },
    { "i": 2, "poss": 1, "off": "a", "type": "check", "score": [0, 0] },
    {
      "i": 3,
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
      "i": 4,
      "poss": 1,
      "off": "a",
      "type": "separation",
      "level": "open",
      "p": 0.41,
      "score": [0, 0]
    },
    {
      "i": 5,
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

| Event          | When                               | Fields beyond `i`, `poss`, `off`, `score`, `tags`                    |
| -------------- | ---------------------------------- | -------------------------------------------------------------------- |
| `shootForBall` | Before the game                    | `by`, `made`, `p`                                                    |
| `check`        | Start of a possession at the top   | none                                                                 |
| `clear`        | After a defensive rebound or steal | none                                                                 |
| `turnover`     | The ball is lost                   | `kind` (strip, lost handle, travel, charge), `p`                     |
| `move`         | A move is chosen                   | `move`, `signature`, `p`, `x`, `y` (feet from the basket)            |
| `separation`   | How open the shot is               | `level`, `p`                                                         |
| `shot`         | The attempt and its result         | `move`, `pBlock`, `blocked`, `pFoul`, `foul`, `pMake`, `made`, `pts` |
| `rebound`      | After a miss                       | `by`, `offensive`, `p`                                               |
| `end`          | Game over                          | `winner`                                                             |

**Tags** are plain facts about the game the engine already knows, so commentary never has to work them out: `firstScore`, `run:N` (N straight points), `leadChange`, `tied`, `gamePoint`, `winBy2` (past 10–10), `cap` (game ends at 15), `shutoutAlive`, `signature`, `longShot` (made with _p_ under 30%). "Upset" comes from the win probability, so the result screen adds it, not the log.

**Commentary** is a pure function of the log, the line bank and the presentation stream. Each line has an event type, the tags it needs, and placeholders (`{off}`, `{def}`, `{move}`, `{pct}`, `{score}`, `{era}`). Lines use players' names, never pronouns, and never make a player the speaker. Every event type has at least three lines so repeats are rare. The play-by-play shows one line per possession, plus extras on big moments.

**Animation** reads each event's position and type. Each event has a set duration. Skip-to-end just draws the final state, and reduced motion shows the text play-by-play only.

A game is about 30–40 possessions and a few hundred events, a few kilobytes. Logs are never stored: the link recreates them.

## 10. Share links

`https://gameto11.danwatsonlabs.com/?a=jordan&b=lebron&seed=42&v=0.1-3f9a1c`

- **`a` and `b`** are slugs. Featured players get a short curated slug (`jordan`, `lebron`). Everyone else gets `first-last`, with the debut season added when two players share a name (`bobby-jones-1974`). Letters, digits and hyphens, lowercase. A slug is never changed or reused. Aliases (`mj`, `michael-jordan`) resolve to the slug. `a` plays on the left; the order doesn't change the win probability.
- **`a` equal to `b`** is allowed: a mirror match.
- **Unknown slug:** the picker opens with that side empty, a "Couldn't find 'xyz'" note and the closest matches.
- **`seed`** is a whole number from 0 to 4,294,967,295. Leading zeros are dropped. Missing, empty, negative, too big or not a whole number: the app picks a random seed and writes it into the address bar (replacing, not adding, a history entry), so whatever game is on screen can always be shared.
- **`v`** is the model version (major.minor) and the first six characters of the data hash. The Share button adds it. If it matches, the game replays exactly. If it's older, the app replays the same matchup and seed on the current model with a note: "This game was first played on an older version of the model." Old engines aren't kept. No `v` means current.
- **"Run it back"** keeps `a` and `b` and picks a new seed (a new history entry).
- Other parameters are ignored.

## 11. Tests

Tests come before the code they cover, as in the other rules packages. Every fixture uses fictional players. The real-data calibration runs as a separate, slower suite.

**Engine** (`packages/gameto11-engine`, Vitest)

- **Rules.** The game ends exactly when a player reaches 11 with a 2-point lead, or 15. Nothing follows `end`. After a make, the same player has the ball. After a defensive rebound or steal, a `clear` comes before any shot. Threes score 2 and everything else 1. Fouls never flip the ball and never award free throws. The safety stop is never hit across 100,000 random fictional matchups.
- **Determinism.** The same players, seed and versions give a byte-identical log (golden logs for a few fictional matchups). Different seeds give different logs. Swapping the line bank or the animation flourishes changes no outcome field. Evening out a factor leaves every roll it doesn't touch unchanged.
- **Probabilities.** Every probability stays between 3% and 97% over many generated profiles. More skill never lowers a make chance. More defender reach never raises a rim make chance. More defender quickness never makes drives more open. Better ball security never adds turnovers.
- **Symmetry.** The win probability for (a, b) is exactly 100% minus (b, a). A mirror match lands at 50% ± 1.5 points.
- **Sanity matchups.** A 7'2" rim protector against a 5'10" shooter: the shooter makes a lower share at the rim than on jumpers, and the big makes post-ups above the base rate. Two identical bodies, one a +3 _z_ shooter and one a −1 shooter: the shooter wins more than 75%. Two players identical except quickness: the ablation credits quickness with nearly the whole edge, and the leftover is under 1 point.
- **Ablation.** Effects of untouched groups are near zero. Common random numbers shrink the effects' standard error compared with fresh seeds (the size of the gain goes in the eval).
- **Confidence.** A profile with imputed core ratings is tagged thin. The matchup takes the weaker tag. A thin-data pair gets a wider data range than a solid pair with the same values.
- **Links.** A table of cases: valid, alias, unknown slug, mirror, missing seed, `abc`, `-1`, `4294967296`, `042`, `4.2`, old `v`, extra parameters.
- **Event log.** Every event matches the schema. Each event's score equals the points so far. Tags are right on hand-built logs.
- **IP lint.** No commentary line makes a player the speaker. No team name, nickname or abbreviation (from the database's teams table), and no "NBA" outside the disclaimer, in the line bank, the UI copy or the exported data. The character builder's input has body fields only.

**Pipeline** (`pipelines/tests/test_gameto11_export.py`, pytest)

- **Era ratings.** In every season, the peers' minutes-weighted mean is about 0 and their spread about 1 for every stat.
- **Coverage.** A zero in minutes and a null steal both count as missing, not as zero. Coverage boundaries match the database's own (`v_stat_first_tracked`).
- **Imputation.** The backcast on 1983–1990 players lands near 68% within ±1 `sd`.
- **Three-point shooting.** Low-volume shooters are pulled toward their FT%-predicted 3P%, high-volume shooters barely move, and pre-1979 players get the FT%-predicted value with its `sd`.
- **Rating window.** It picks the best three-season stretch and handles short careers, short seasons and seasons under 40 games.
- **Curated file.** Every row has a source. Each shot mix sums to 1, and the three share is within 0.02 of the database's 3PA/FGA where threes were recorded. Move labels come from the fixed list. Values are in range.
- **Export.** The output is byte-identical across runs and carries `asOf` and SHA-256, like the other `data/nba` exports.

**App** (`apps/gameto11`)

- A whole game renders from a log fixture alone, with no engine call.
- Reduced motion shows the text play-by-play only.
- A share link opened fresh shows the same final score and events.
- The disclaimer is on every route and on the share image.
- Checked at 375px, with AA contrast, and the play-by-play in a polite live region.

## 12. Assumptions to confirm

Answer by number. The product's assumptions are in the [PRD](../prd/gameto11.md#assumptions-to-confirm).

- **M1. Era-relative skills, absolute bodies.**
- **M2. No era-strength adjustment in v1.** An average player in 1955 counts the same as an average player in 2025.
- **M3. Rating window.** The best three straight seasons with 40+ games, by era-relative Game Score. Regular season only.
- **M4. Game rules.** 1s and 2s, to 11, win by 2, ends at 15, no free throws, shoot for the ball to start.
- **M5. Everyone plays with the arc.** Players from before 1979-80 take few deep shots (curated), and their deep-shot skill comes from FT%.
- **M6. Players lean toward their edges,** held between two-thirds and one and a half times a move's usual share.
- **M7. No hot hand.** Each shot is independent of the last. Commentary can still call a streak.
- **M8. No fatigue, shot clock or out of bounds.**
- **M9. Calibration target C1.** Two average players score on 42–48% of possessions.
- **M10. Calibrated, not fitted.** Base rates, contest effects and size effects are tuned to the targets in section 6, because no 1-on-1 data exists. The app says so.
- **M11. Athletic ratings.** One all-time 0–100 scale, with combine numbers from 2000 on and cited reports or tagged estimates before. I draft them; you review.
- **M12. Heights as listed,** with no shoe adjustment, using a curated barefoot measurement where there is one. One weight per career.
- **M13. The database only, in v1.** Official season totals exist elsewhere for some stats the database's early box scores lack (season field-goal attempts and rebounds from the 1950s, for example). Add a second source later if too many featured legends come out "thin".
- **M14. About 100 featured players fully curated.** The other ~2,000 get imputed athletic ratings and wingspan, no signature moves, and a tag that says so.
- **M15. Defensive awards** are used only as a prior for on-ball defense, which matters most before steals and blocks were recorded.
- **M16. Run counts.** 10,000 games for the win probability, 14 × 1,000 for the "why", 20 × 500 for the data range. Tuned to the speed budget in the build. Start-screen matchups computed at build time.
- **M17. Display thresholds.** Effects under 2 points read "about even". A leftover over 5 points gets a note. Upset under 40%, stunner under 20%.
- **M18. Old links** replay on the current model with a note, rather than keeping old engines.
- **M19. Slugs.** Short curated slugs for featured players, `first-last` for the rest, debut season added on a clash, never reused.
- **M20. Active players** are rated on completed seasons only, through 2025-26.
