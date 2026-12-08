# PRD: Game to 11

**Status:** Draft plan, no code yet · **Owner:** Dan Watson · **App:** `apps/gameto11` → gameto11.danwatsonlabs.com
**Model:** [model spec](../gameto11/model-spec.md) · **Data:** [stats source](../data/stats-source.md)

Pick any two NBA players from any era. Watch them play 1-on-1 to 11, make-it-take-it, as cartoons. Get a winner, a score, how often each would win, and the numbers that decide it.

## Problem

"Jordan or LeBron?" "Could a 1960s center score on a modern one?" Fans have argued these for decades and never settled one. Each side brings stats, but the stats come from different eras, against different players, under different rules. And nobody gets to watch the game.

Game to 11 plays the game. It puts each player's era-adjusted skills and real body on one court, plays it out possession by possession, and then says why the winner won, in points of win probability.

## Who it's for

- **Fans** who want to settle an argument (or start one) and send the link to a friend.
- **Hiring managers** in sports tech and analytics. The app shows a simulation built on messy historical data, a model that explains its own answer, honest handling of missing data, and care about likeness and IP.

## The feel

Sports science meets cartoons meets a barstool argument, with a sense of the game's history.

- **Sports science.** A tale of the tape before the game: height, wingspan, weight, quickness and bounce side by side, and the era each player's skills are measured against.
- **Cartoons.** Bright colors, bouncy original characters, squash and stretch on dunks and blocks, big type for the score.
- **Barstool argument.** The result is a scorecard you can argue with: "Quickness: Jordan +9. Size: LeBron +5." The commentator has opinions, and the numbers back them up.
- **History.** Era badges, a vintage scoreboard, and commentary that knows when the rules changed ("No three-point line in 1965. Shooting from out there anyway."). The badges follow real rule changes:

  | Badge            | Seasons      | What changed                   |
  | ---------------- | ------------ | ------------------------------ |
  | No-clock days    | 1946–1954    | No shot clock yet              |
  | Shot-clock era   | 1954–1979    | 24-second clock (1954-55)      |
  | Three-point line | 1979–2004    | The arc arrives (1979-80)      |
  | Hands-off era    | 2004–2014    | Hand-checking banned (2004-05) |
  | Pace and space   | 2014–present | Threes take over               |

No league or team marks appear anywhere (see [Likeness and IP rules](#likeness-and-ip-rules)).

## The flow, phone first

1. **Pick two players.** Search by name, filter by era, or tap "Surprise me". The start screen offers a few featured matchups ("Big men 50 years apart", "Point guards across eras"). Each pick shows a card with the era badge, position, years and data confidence.
2. **Tale of the tape.** Two cartoon characters side by side, drawn to the players' real proportions, with the measurements under them. This is the eye-catching visual, right under the header.
3. **Shoot for the ball.** Each takes a long shot. When one makes it and the other misses, the maker starts with the ball.
4. **The game.** A half-court animation, the play-by-play under it, the scoreboard on top. Play at 1x or 2x, or skip to the end. With reduced motion turned on, it's text play-by-play and the scoreboard.
5. **The result, takeaway first.** "Jordan wins 11–8, and would win 63 of 100. Quickness is the difference." Under it:
   - the scorecard: the top three factors, each in points of win probability, and whom it favors;
   - this game's shot chart and box score (made and tried, by move);
   - a data-confidence chip ("Data: thin. 1950s box scores rarely recorded rebounds or minutes.");
   - "How this works," folded away, linking to the case study.
6. **Share and run it back.** "Share" copies a link that replays this exact game. "Run it back" plays a new game between the same two. The win probability stays the same; the game changes.

## v1 scope

- **Player pool:** every player with 200+ regular-season games (about 2,100). About 100 featured players have fully curated profiles. The rest have their curated fields estimated from their stats and size, and their card says so.
- **One profile per player:** the player's best three-season stretch.
- **Game rules** as set out in the [model spec](../gameto11/model-spec.md#1-game-rules): 1s and 2s, to 11, win by 2, capped at 15, make-it-take-it.
- **The model:** seeded games, a 10,000-game win probability with its range, a factor-by-factor "why", and data-confidence tags.
- **Commentary:** a bank of written lines for one fictional commentator, picked from the event log.
- **Sharing:** links that replay the exact game, and a share image with the result and the disclaimer.
- **Access:** checked at 375px wide, usable by keyboard and screen reader, reduced-motion mode.
- **Cost:** a static site with no database, no API and no AI calls. Nothing to run beyond hosting.
- **Footer:** the case-study link (`<CaseStudyLink slug="gameto11" />`) and the disclaimer.

## Out of scope

**Never:**

- Anything that looks like a real player, and any league or team logo, team name, team color, uniform or jersey number.
- Quotes from players, real or invented. Real broadcasters' voices or catchphrases.
- Betting language (odds, lines, spreads, picks) or links to sportsbooks.
- Ads, merchandise or paid features.

**Not in v1, maybe later:**

- Picking a specific season ("1991 Jordan vs 2013 LeBron").
- AI-written recaps. When they come, they're written from the event log only and default to replay mode ([ADR-002](../adr/002-ai-modes.md)).
- Best-of-seven series, brackets, an all-time tournament.
- A "time machine" switch between era-adjusted and raw numbers, and an era-strength slider.
- Sound and voice. 2-on-2. Other leagues.
- Accounts, saved games, leaderboards, custom players, editable ratings.
- The season under way. Active players are rated on completed seasons only (through 2025-26).

## Likeness and IP rules

Game to 11 uses real players' names and public statistics, and nothing else of theirs.

| Rule                                        | What it means in the app                                                                                                                                                                                                                                                                                                            | How it's enforced                                                                                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Original cartoon characters, not likenesses | Characters are built from one set of original parts. Only their proportions change, from height, weight and wingspan. No faces modeled on anyone, no hairstyles, beards, tattoos, headbands, goggles, sleeves or signature looks. One player is the app's first color, the other its second color. Never skin tones or team colors. | The character builder accepts only body measurements and a side. A test checks its input has no other field. Design review before launch.                                      |
| No league or team marks                     | Plain tank tops in the two app colors, no numbers. A generic half court. Player cards show era and position, never teams. "NBA" appears only in plain descriptions ("played in the NBA from 1984 to 2003") and the disclaimer.                                                                                                      | A test scans the data files, commentary lines and UI copy for team names, nicknames and abbreviations (from the database's teams table), and for "NBA" outside the disclaimer. |
| No invented player quotes                   | Players never say anything. Every line belongs to the app's fictional commentator and describes what happened in the simulation.                                                                                                                                                                                                    | A test fails any commentary line that makes a player the speaker (a player placeholder followed by "said", "says", "told", "yells" and the like, or by a quotation).           |
| No real broadcasters                        | The commentator is an original character with an original name, not a sound-alike. No real announcers' catchphrases.                                                                                                                                                                                                                | The line bank is reviewed before launch, and a test blocks a list of known catchphrases.                                                                                       |
| Plain names for moves                       | Signature moves get plain descriptions ("baseline fadeaway", "running hook"), not nicknames tied to a player.                                                                                                                                                                                                                       | Move labels come from a fixed list, checked when the curated file is validated.                                                                                                |
| Unofficial and not affiliated               | The disclaimer below sits in every page footer, on the share image and on the About page.                                                                                                                                                                                                                                           | A test checks the footer on every route and the share-image snapshot.                                                                                                          |
| Simulations, not facts                      | Results read as simulations: "In 10,000 simulated games, Jordan wins 63%." No claim that one player "would" beat another.                                                                                                                                                                                                           | Copy review.                                                                                                                                                                   |

**Disclaimer (draft):**

> Game to 11 is an unofficial fan project. It is not affiliated with, endorsed by or sponsored by the NBA, any team or any player. Player names are used only to say whose public statistics drive each simulation. The characters are original cartoons, not likenesses. All commentary is written for the app's fictional commentator; no player said any of it. Games are simulations, not predictions or facts.

**The commentator.** An original character, working name **Chalky**: a retired gym teacher with a clipboard, a whistle and a stat for everything. Chalky supplies the sports-science voice ("That's a 31% shot. Didn't matter."), the barstool voice ("I've been saying it since 1987."), and the history ("Last time a hook shot looked this good, the shot clock was brand new."). Chalky refers to players by name, not pronoun.

## How it's built

- **App.** `apps/gameto11`: Next.js (App Router), TypeScript and Tailwind, static. Dev port 3003. A new Vercel project on gameto11.danwatsonlabs.com that builds only when its app or packages change ([ADR-001](../adr/001-hosting-split.md)'s build budget).
- **Engine.** `packages/gameto11-engine`: pure TypeScript with Vitest. It holds the possession simulation, the 10,000-game run, the factor ablation, the event log, the commentary picker and link parsing. Tests come first, as in the other rules packages. The app shows the engine's results and never computes them. The engine runs in a Web Worker so the page stays smooth. It reuses the seeded generator in `packages/player-model/src/sim.ts`, moved to a shared spot if both packages need it.
- **Data.** `pipelines/nba/gameto11_export.py` reads the NBA Analytics snapshot read-only, like the other exports. It computes era-relative ratings, how much of each stat was recorded, and estimates for what wasn't. Curated fields live in a hand-edited file (`data/gameto11/curated.csv`) with a source on every row. The export joins the two and writes a small search index plus one JSON file per player, fetched only when that player is picked, with `asOf`, source and SHA-256, like `data/nba/*.json`.
- **Look.** Its own theme file, `packages/ui/src/styles/theme-gameto11.css`, applied with `data-theme="gameto11"`, the same way the front office hub has its own theme. A Game to 11 section goes into the [design brief](../design-brief.md) before the build.
- **Characters and animation.** SVG characters, animated from the event log alone. The animation library is chosen in the build PR.
- **Case study.** The site gets a `/projects/gameto11` stub when the app ships.

## Success measures

- **Readers.** Three testers can say who won, by how much and the main reason, from the result screen alone, on a phone.
- **Sharing.** Every share link replays the same game, event for event. A test proves it, and it's checked again on a preview deploy.
- **Model.** The calibration tests in the [model spec](../gameto11/model-spec.md#6-calibration) pass and are written up in `docs/evals/gameto11-v0.md`.
- **Speed.** On a mid-range phone, the win probability appears within 1 second and the "why" within 3, filling in as it goes. The first game starts within 2 seconds on 4G.
- **Honesty.** Every player card shows its data confidence, and no win probability appears without its range.
- **Access.** AA contrast, full keyboard use, the play-by-play read out politely to screen readers, and reduced motion respected.

## Phases

1. **v1: the game.** Everything in [v1 scope](#v1-scope).
2. **v2: the argument goes deeper.** Pick a season. AI recaps (replay by default, bring-your-own-key for live). Best-of-seven and brackets. The time-machine switch and era-strength slider. Shapley values for the "why" if the simple method leaves too much unexplained ([model spec](../gameto11/model-spec.md#8-the-why-factor-ablation)).
3. **Later.** Sound, 2-on-2, other leagues.

## Decisions that get an ADR before the build

- Skills measured against each player's own era; bodies measured absolutely.
- The game rules and what counts as a possession.
- What an old share link shows after the model changes.

## Assumptions to confirm

Answer by number. The model's own assumptions are in the [model spec](../gameto11/model-spec.md#12-assumptions-to-confirm).

- **P1. Player pool.** Everyone with 200+ regular-season games (about 2,100 players), with about 100 featured players fully curated.
- **P2. Who curates.** I draft the featured list and every curated field with a source on each row. You review before launch.
- **P3. One profile per player**, from the player's best three seasons. A season picker waits for v2.
- **P4. Characters.** Built from body measurements only, in the two app colors, never skin tones.
- **P5. Commentator.** An original character, working name Chalky.
- **P6. Real names, used as plain text** to say whose stats drive the game, with the disclaimer, and nothing sold. This isn't legal advice. If you want a lawyer's read on using real names (right of publicity), get it before launch.
- **P7. No team names, even in text.** Cards say "Guard, 1984–2003", never a city or team.
- **P8. Era badges** and their boundaries as in the table above.
- **P9. Completed seasons only** for active players (through 2025-26). The season under way joins after it ends.
- **P10. Static app.** No database, API or AI calls in v1.
- **P11. Speed budget.** Win probability within 1 second and the "why" within 3 seconds on a mid-range phone.
- **P12. Wording.** "Win probability" and "wins 63 of 100", never "odds" or "line".
- **P13. Share image** shows the matchup, the final score, the win probability and the disclaimer.
- **P14. Hosting.** Its own Vercel project, dev port 3003, case study at danwatsonlabs.com/projects/gameto11.
