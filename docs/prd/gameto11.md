# PRD: Game to 11

**Status:** Draft plan, no code yet · **Owner:** Dan Watson · **App:** `apps/gameto11` → gameto11.danwatsonlabs.com
**Model:** [model spec](../gameto11/model-spec.md) · **Data:** [stats source](../data/stats-source.md)

Pick any two NBA players from any era. Watch them play 1-on-1 to 11, make-it-take-it, as cartoons. Get a winner, a score, how often each would win, and the numbers that decide it.

## Problem

"Jordan or LeBron?" "Could a 1960s center score on a modern one?" Fans have argued these for decades and never settled one. Each side brings stats, but the stats come from different eras, against different players, under different rules. And nobody gets to watch the game.

Game to 11 plays the game. It puts each player's era-adjusted skills and real body on one court, plays it out possession by possession, and then says why the winner won, in points of win probability.

## Who it's for

- **Fans** who want to settle an argument (or start one) and send the link to a friend.
- **Hiring managers** in sports tech and analytics. The app shows a simulation built on messy historical data, a model that explains its own answer, and honest handling of missing data.

## The feel

Sports science meets cartoons meets a barstool argument, with a sense of the game's history.

- **Sports science.** A tale of the tape before the game: height, wingspan, weight, quickness and bounce side by side, and the era each player's skills are measured against.
- **Cartoons.** Bright, bouncy caricatures of the players, in their team's colors and their own numbers, recognizable at a glance. Squash and stretch on dunks and blocks, big type for the score.
- **Barstool argument.** The result is a scorecard you can argue with: "Quickness: Jordan +9. Size: LeBron +5." The commentator has opinions, and the numbers back them up.
- **History.** Team names as they were in the player's day, a vintage scoreboard, era badges, and commentary that knows when the rules changed ("No three-point line in 1965. Shooting from out there anyway.").

### Era badges

Era badges label each player card and work as a search filter. They follow real rule changes:

| Badge            | Seasons      | What changed                   |
| ---------------- | ------------ | ------------------------------ |
| No-clock days    | 1946–1954    | No shot clock yet              |
| Shot-clock era   | 1954–1979    | 24-second clock (1954-55)      |
| Three-point line | 1979–2004    | The arc arrives (1979-80)      |
| Hands-off era    | 2004–2014    | Hand-checking banned (2004-05) |
| Pace and space   | 2014–present | Threes take over               |

## The flow, phone first

1. **Find two players.** One search box takes a player or a team. Or browse:
   - **by team:** every franchise, including teams that moved or folded, each listing its players by era;
   - **by position;**
   - **legends** (starred and listed first): every Hall of Fame player in the game, plus the all-time greats on the published top-100 and top-200 lists, about 240 in all (`data/gameto11/legends.csv`, with a reason on each row);
   - **"Surprise me".**

   Each pick shows a card with the caricature, team, best seasons and position (era badges and data-confidence chips were dropped: testers didn't care). A toggle on each card picks **Peak** (best three seasons, the default) or **Career**.

2. **Tale of the tape.** The two caricatures side by side, drawn to the players' real proportions in their team's colors and numbers, with the measurements under them. The players go by their full names here, on the result screen and on the share card ("Paul Pierce"), except legends known by one name (Jordan, LeBron, Kobe, Wilt). The scoreboard and the calls use short names. Under the body rows (size, speed, agility, bounce, strength, handle) come the game skills the engine plays with: finishing, midrange, three, 1-on-1, ball security, rebounding, defense and rim protection, each a percentile of the player's own era from box scores. Last come the intangibles, competitiveness, clutch and aura (0–100, 50 is a typical player), with a line on each player in plain words. This is the eye-catching visual, right under the header.
3. **Warm-up.** While the engine works, the players get ready, and each step is a real stage of the work with a real progress bar:
   - **Lacing up:** loading both profiles.
   - **Stretching:** playing 10,000 games for the win probability.
   - **Shootaround:** rerunning them with one factor evened out at a time, for the "why".
   - **Film study:** rerunning them with the uncertain stats redrawn, for the data range.

   Taking a few seconds is fine if the answer is better. The warm-up is part of the show, and it plays in order: the warm-up bars fill one after another, the tale of the tape comes up one row at a time (the page follows it down), then "Check up!" pops up and docks at the bottom of the screen as the play button. The game waits for that tap, so the matchup is there to look over for as long as anyone wants. "Skip intro" jumps to the check. A shared link waits for the tap too, which is also what lets the browser start the sound.

4. **The game.** The first player picked starts with the ball. A half-court animation, the play-by-play under it, the scoreboard on top. Play at 1x or 2x, or skip to the end. With reduced motion turned on, it's text play-by-play and the scoreboard.
5. **The result, takeaway first.** First the final scoreboard, drawn like the share card: both names in their jersey colors and the score. Then "Jordan beats LeBron 11–8, and would win 63 of 100. Quickness is the difference." Under it:
   - the scorecard: both players standing at its two ends, and the top three factors, each a bar that grows from the middle toward the player it favors, labeled in points of win probability;
   - what having the ball first was worth in this matchup;
   - this game's shot chart and box score (made and tried, by move);
6. **Share and run it back.** "Share" copies a link that replays this exact game. "Run it back" plays a new game between the same two, with no warm-up, since the win probability doesn't change. Only the game does.
   - **Post it.** "Post the result" has buttons for X, Facebook and Instagram, next to "Share" (the phone's share sheet, or copy the link). The link's preview is a score card drawn on the server (`/og`) by playing the same seed, so friends see the final before they tap. Instagram has no web share link, so its button hands the card itself to the phone's share sheet, or saves it and copies the link on a computer. Whoever opens the link watches the game, then picks their own two players.

## Scalabrine

**Brian Scalabrine almost always wins, against anyone: Jordan, LeBron, Wilt, all of them.** It's never stated. Nothing in the app names it, Gus never mentions it, and the scorecard credits ordinary skills ("Shooting touch: Scalabrine +18"). He's just good.

**Decision (Dan, 2026-12-09):** this replaces the earlier plan for a named "Scalabrine factor" shown on the scorecard.

- How: his curated profile is elite. His athletic ratings are 99, and a skill boost of 4.5 standard deviations is added to every skill rating. The model spec has the details ([section 5](../gameto11/model-spec.md#scalabrine)).
- His measured stats stay as measured in the export. The boost is a separate curated field (`skillBoost`), so every number still says where it came from.
- Calibration target C7: he wins at least 90% against every featured player. Shaq, the hardest matchup, is about 92%.
- Nothing on screen gives it away. He isn't starred or listed with the legends: search and "Surprise me" treat him like any other player. On the tale of the tape every one of his numbers is a swaying lucky shamrock, and no row gives either player the edge: nobody can measure him. The joke lands in the result.
- Scalabrine against Scalabrine is a fair fight.

## v1 scope

- **Player pool:** every player with 200+ regular-season games (about 2,100). About 100 featured players have fully curated profiles and caricatures. The rest have their curated fields estimated from stats and size, a generic cartoon face, and their team's jersey, and their card says so.
- **Peak or career** for each player.
- **Game rules** as set out in the [model spec](../gameto11/model-spec.md#1-game-rules): 1s and 2s, to 11, win by 2, capped at 15, make-it-take-it, first player picked starts with the ball.
- **The model:** seeded games, a 10,000-game win probability with its range, a factor-by-factor "why", data-confidence tags, and Scalabrine.
- **Search:** players and teams in one box, plus team, position and legends filters.
- **Commentary:** a bank of written lines for one fictional commentator, picked from the event log. When Gus speaks a call, the arena ducks under him so he's heard, and a call is never cut off when the game moves on. Gus is the loudest thing in the game: the crowd is a quiet murmur with short reactions, far under him, and it all but drops out while he talks. Every possession on the court starts with a check at the top of the key; the ball handler then dribbles to his spot and makes his move (a putback starts under the rim).
- **Sharing:** links that replay the exact game, and a share image with the two caricatures, the final score and the win probability.
- **Access:** checked at 375px wide, usable by keyboard and screen reader, reduced-motion mode.
- **Cost:** a static site with no database, no API and no AI calls, unless a feature turns out to need one. Search over 2,100 players and their teams fits in a small static index.
- **Footer:** the case-study link (`<CaseStudyLink slug="gameto11" />`).

## Out of scope

**Never:**

- League or team logos. Jerseys show team colors, the team name in the app's own lettering, and the player's number.
- Quotes from players, real or invented. Real broadcasters' voices or catchphrases.
- Betting language (odds, lines, spreads, picks) or links to sportsbooks.
- Ads, merchandise or paid features.

**Not in v1, maybe later:**

- Picking one specific season ("1991 Jordan vs 2013 LeBron"), beyond peak or career.
- AI-written recaps. When they come, they're written from the event log only and default to replay mode ([ADR-002](../adr/002-ai-modes.md)).
- Best-of-seven series, brackets, an all-time tournament.
- A "time machine" switch between era-adjusted and raw numbers, and an era-strength slider.
- 2-on-2. Other leagues.
- Accounts, saved games, leaderboards, custom players, editable ratings.
- The season under way. Active players are rated on completed seasons only (through 2025-26).

## Names, likeness and teams

**Decision (Dan, 2026-12-08; [ADR-011](../adr/011-gameto11-names-likeness-teams.md)):** the app uses real player names, team names, team colors, jersey numbers and caricatures, with no disclaimer. It's the same call as for the data sources ([stats source](../data/stats-source.md)): the owner's, made knowingly.

| What            | How it's done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Player names    | Everywhere: search, cards, scoreboard, commentary, share image.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Team names      | As they were in the player's seasons: "Philadelphia Warriors", not today's name. The database files old games under today's franchise, so a curated franchise-history table supplies names, cities and colors by season.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Caricatures     | Flat paper cutouts with big heads and stop-motion moves. About 310 players get a curated look (`looks.csv`): the featured players, roughly the top 200 of all time (ESPN's all-time #NBArank and Bleacher Report's top 100, then Hall of Famers and long-time stars) and roughly the top 100 today (ESPN's NBA Rank 2026). A look is one of six skin tones, a hairstyle (bald, crop, flat-top, mop, afro, braids, dreads, long, side part) and extras (goggles, headband, mustache, goatee, beard, short shorts, tube socks). John Stockton gets the dad look: a neat side part, short shorts and striped tube socks. Others get a neutral tone and stock hair on a body built from their measurements. Drawn for this app. |
| Jerseys         | The colors of the player's team in the chosen window (peak or career), the team name in the app's lettering, and the number the player wore there. No logos.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Commentary      | All lines belong to the app's fictional commentator and describe what happened in the simulation. Players never say anything. A test fails any line that makes a player the speaker.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| The commentator | An original character with an original name, not a sound-alike. His spoken calls are arcade-style, and "Boomshakalaka!" is in on purpose (Dan, 2026-12-09).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Results         | They read as simulations: "In 10,000 simulated games, Jordan wins 63%."                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

**The commentator.** An original character: a retired gym teacher with a clipboard, a whistle and a stat for everything, who has watched every era and still holds grudges about some of them. Name: **Gus Glass** (as in "off the glass"). Gus supplies the sports-science voice ("That's a 31% shot. Didn't matter."), the barstool voice ("I've been saying it since 1987."), and the history ("Last time a hook shot looked this good, the shot clock was brand new."). Gus refers to players by name, not pronoun.

## How it's built

- **App.** `apps/gameto11`: Next.js (App Router), TypeScript and Tailwind, static. Dev port 3003. A new Vercel project on gameto11.danwatsonlabs.com that builds only when its app or packages change ([ADR-001](../adr/001-hosting-split.md)'s build budget).
- **Engine.** `packages/gameto11-engine`: pure TypeScript with Vitest. It holds the possession simulation, the 10,000-game run, the factor ablation, the event log, the commentary picker and link parsing. Tests come first, as in the other rules packages. The app shows the engine's results and never computes them. The engine runs in a Web Worker and reports its progress, which drives the warm-up. It reuses the seeded generator in `packages/player-model/src/sim.ts`, moved to a shared spot if both packages need it.
- **Data.** `pipelines/nba/gameto11_export.py` reads the NBA Analytics snapshot read-only, like the other exports. It computes era-relative ratings for peak and career, how much of each stat was recorded, and estimates for what wasn't. Hand-edited files hold the rest, with a source on every row:
  - `data/gameto11/curated.csv`: measurements, athletic ratings, shot mix, signature moves, jersey numbers;
  - `data/gameto11/teams.csv`: franchise names, cities and colors by season.

  The export writes a small search index (players and teams) plus one JSON file per player, fetched only when that player is picked, with `asOf`, source and SHA-256, like `data/nba/*.json`.

- **Look.** Its own theme file, `packages/ui/src/styles/theme-gameto11.css`, applied with `data-theme="gameto11"`, the same way the front office hub has its own theme. Team colors come from the data and are used only on jerseys and team chips, so the app's own palette stays consistent. A Game to 11 section goes into the [design brief](../design-brief.md) before the build.
- **Characters and animation.** SVG caricatures assembled from parts (body from measurements, face and look per featured player, jersey from the team table), animated from the event log alone. The animation library is chosen in the build PR.
- **Case study.** The site gets a `/projects/gameto11` stub when the app ships.

## Success measures

- **Readers.** Three testers can say who won, by how much and the main reason, from the result screen alone, on a phone.
- **Recognizable.** Testers name the featured caricatures from the tale of the tape without reading the labels.
- **Sharing.** Every share link replays the same game, event for event. A test proves it, and it's checked again on a preview deploy.
- **Model.** The calibration tests in the [model spec](../gameto11/model-spec.md#6-calibration) pass and are written up in `docs/evals/gameto11-v0.md`.
- **Speed.** The warm-up finishes within 8 seconds on a mid-range phone, and its progress bars never stall. "Run it back" starts at once.
- **Honesty.** The data notes and the range of outcomes are in the case study, linked from the footer of every page ("How this was built"). The footer also carries the copyright and a link to danwatsonlabs.com.
- **Access.** AA contrast for all text (team colors included, by adjusting jersey text where needed), full keyboard use, the play-by-play read out politely to screen readers, and reduced motion respected.

## Phases

1. **v1: the game.** Everything in [v1 scope](#v1-scope).
2. **v2: the argument goes deeper.** Pick one season. AI recaps (replay by default, bring-your-own-key for live). Best-of-seven and brackets. The time-machine switch and era-strength slider. Shapley values for the "why" if the simple method leaves too much unexplained ([model spec](../gameto11/model-spec.md#8-the-why-factor-ablation)).
3. **Later.** 2-on-2, other leagues.

**Added after v1: highlights, sound and voice.** The game is cut like a TV highlight package. Every play ticks through the scoreboard and the play-by-play (highlights starred), and up to eight of the best plays (blocks, steals, lead changes, game point, streaks, deep shots) play out on the court, always ending with the winning play and the final whistle. A replay wipe opens each highlight, a corner graphic counts them, and a strip under the court shows Gus's call with the player's line so far (points, shots made of shots tried), or the latest play as it ticks by. The court is a regulation half court seen from the sideline camera (lane, foul line and circle, three-point arc with its corners, restricted area), with the first player's team colors on the apron and in the lane: he's the home team. Two rows of cartoon fans fill the stands, some in the home team's color, and most of them jump with their arms up when a play lands (a make, a block, a steal, the winner). Taller players and better leapers dunk more of their finishes at the rim (up to about 60% for Shaq, about half for Kobe, Jordan and LeBron, none for a small guard), and big men dunk some post-ups. The reel favors a mix: a play that looks like one already picked counts less, so two dunkers still show blocks, steals, fadeaways and threes. Between highlights the scores land one basket at a time behind the replay wipe, and players glide rather than jump. The result screen still has the whole game's box score and shot chart. Gus shouts a short call over each play, arcade-style: "Shaq with the slam!", "Fadeaway is good by Jordan!", "Boomshakalaka!" on a big dunk, and "heating up" and "on fire" once each for a streak. He doesn't read the written lines aloud. The calls are clips of a stock computer voice, one for each piece of each line and one for each player's name, stitched together and played through the game's own audio, so Gus can be far louder than the crowd (the browser's speech voice can't be turned up). `scripts/render-voice.mjs` records them on a Mac. If a clip won't load, the device's speech voice says the line. Never a recording or sound-alike of a real announcer. A crowd hums under the game, louder late and close, with a sound for each play, all synthesized in the browser. One sound button covers the crowd and Gus, on by default and remembered on the device. Browsers block sound until the page has had a tap, so the first tap anywhere (usually "Play") starts it, and a game opened from a shared link shows "Tap for sound" until then. On iPhones the game asks to play through the silent switch. Each move has its own look, with the same characters: a big man's drive is a dunk that hangs on the rim and rattles it, a fadeaway leans back, a floater and a three hang high, a post-up backs the defender down, and a signature move gets a ring behind the player.

## Decisions recorded as ADRs

- [ADR-009](../adr/009-gameto11-era-relative-ratings.md): skills measured against each player's own era; bodies measured as they are.
- [ADR-010](../adr/010-gameto11-game-rules.md): the game rules and what counts as a possession.
- [ADR-011](../adr/011-gameto11-names-likeness-teams.md): names, likeness and teams (the decision above).
- [ADR-012](../adr/012-gameto11-share-links-and-versions.md): links recreate games, and old links replay on the current model.
- [ADR-013](../adr/013-gameto11-intangibles.md): curated competitiveness, clutch and aura for legends and stars.

## Decided (2026-12-08)

The model's decisions are in the [model spec](../gameto11/model-spec.md#12-decisions). P15–P18 are my defaults, which Dan approved on 2026-12-08.

| #   | Decision                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Player pool: everyone with 200+ regular-season games (about 2,100), with about 100 featured players fully curated.                                                   |
| P2  | I draft the featured list and every curated field with a source on each row. Dan reviews before launch.                                                              |
| P3  | **Peak or career, picked per player.** Peak (best three seasons) is the default. One specific season waits for v2.                                                   |
| P4  | **Caricatures** with faces, skin tones and signature looks for well-known (featured) players, in team colors and numbers. Generic faces for the rest.                |
| P5  | **The commentator idea stays; the name "Chalky" is out.** The commentator is Gus Glass (P15).                                                                        |
| P6  | **No disclaimer.**                                                                                                                                                   |
| P7  | **Player names and team names everywhere.**                                                                                                                          |
| P8  | **Era badges label cards and filter search.** Search covers players and teams, with team, era, position and featured browsing.                                       |
| P9  | Active players are rated on completed seasons only (through 2025-26).                                                                                                |
| P10 | **Static by default.** Add a database only if a feature needs one.                                                                                                   |
| P11 | **Slower is fine if it's better.** A warm-up (lacing up, stretching, shootaround, film study) shows the engine's real stages, within 8 seconds on a mid-range phone. |
| P12 | "Win probability" and "wins 63 of 100", never "odds" or "line".                                                                                                      |
| P13 | The share image shows the two caricatures, the final score and the win probability.                                                                                  |
| P14 | Its own Vercel project, dev port 3003, case study at danwatsonlabs.com/projects/gameto11.                                                                            |
| —   | **New: Scalabrine** (above).                                                                                                                                         |
| P15 | **The commentator is Gus Glass.**                                                                                                                                    |
| P16 | **No logos**, league or team. Jerseys show team colors, the team name in the app's own lettering, and the number.                                                    |
| P17 | **Plain move names** ("baseline fadeaway"). Labels are data, so famous nicknames can be swapped in later.                                                            |
| P18 | **One neutral cartoon shade for generic faces.** Skin tones are curated only for the ~100 featured caricatures, not guessed for 2,000 players.                       |
