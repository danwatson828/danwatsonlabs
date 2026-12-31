# ADR-018: Gamecall runs in the browser, on a TypeScript port checked against Python

**Status:** Accepted for the preview; revisit at 200 refits (step 5). [ADR-020](020-gamecall-share-links-and-cards.md) also runs it on the server, for link previews only · **Date:** 2026-12-28

## Context

Gamecall ([PRD](../prd/nfl-decisions.md)) shows what going for it, kicking and punting each do to win probability, with a range from 50 refits of every model. Changing an input should update the answer in under half a second on a phone. The models are fitted in Python (`pipelines/nfl`), where valuing one fourth down with one refit takes 0.04 to 0.15 seconds or more.

**What makes it slow.** One fourth down needs about 2,500 to 6,000 win probability lookups per refit, because every touchdown, field goal and return leads to a kickoff with dozens of possible results. Fifty refits is 125,000 to 300,000 lookups, each through a smooth model and up to 300 small trees.

## Options, measured

On an M-series Mac.

| Option                               | Time for one answer with ranges                                              | First visit                       | Main cost                                                                             |
| ------------------------------------ | ---------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------- |
| **Browser, TypeScript port**         | 25 to 85 ms in Chrome; 80 to 290 ms on one thread                            | 32 KB, then 1.5 MB for the ranges | A second implementation to keep in step                                               |
| Cloud Run, Python as it is           | 2.2 to 2.8 s                                                                 | Cold start, below                 | Far too slow                                                                          |
| Cloud Run, Python rewritten to batch | At least 0.21 to 0.24 s for the lookups alone, plus the rest and the network | Same                              | Also a second implementation. Adds xgboost, scipy and polars to a small API image     |
| Precomputed grid                     | Instant                                                                      | Small                             | Score, clock, spot, distance, timeouts, spread and more: billions of states, times 50 |

**Cold start:** importing the engine and loading 50 fits took 2.3 seconds on this Mac, before a container starts. The API scales to zero, so most visits to a quiet preview would wait. We didn't deploy anything to measure the rest.

## Decision

**The model runs in the browser.** `packages/gamecall-engine` is a TypeScript port of the Python engine. Up to four web workers share the refits.

- **Python stays the source of truth.** It fits, evaluates and ships the models. The port only reads them.
- **They're kept in step by a test.** `export_web.py` writes Python's answers for 400 varied fourth downs with the shipped fit, and for 120 of them with the first and last refit. The port must match every success rate and win probability within **0.01 points**. Its largest miss with the shipped fit is 0.00013 points.
- **It fails closed.** A Python test fails if the packed fit isn't the committed one.
- **The answer comes in two parts.** The shipped fit is 32 KB and answers first. If the ranges take over a quarter of a second, the page shows the numbers and says the ranges are still coming. It doesn't make a call without them.
- **Only what the app needs is ported:** the regular season under this season's rules. _Updated 2026-12-30:_ this now includes fourth downs and tries in overtime, checked against Python on 160 fourth downs and 40 tries. Playoff overtime stays in Python.

**The refits.** Draw `i` depends only on the seed and `i`, so 200 draws would keep the first 50. Win probability, go, field goal and punt are refitted together on the same games. Repeating one draw gave the same file, byte for byte.

**Files in git: 1.5 MB** (`data/nfl/gamecall/draws.bin.gz`), about the size of the decisions table. Fifty raw fits would be about 32 MB. They're committed because rebuilding them needs 550 MB of raw plays that nflverse replaces in place, and Vercel builds from the repo alone. Trees take 23 KB a fit, stored as fixed-size arrays.

## Consequences

- No server, no cold start, no running cost, and it keeps working offline once loaded.
- **Speed on a real phone is an estimate.** With Chrome held to this Mac's low-power cores and three workers, answers took 0.07 to 0.46 seconds, and 0.53 to 0.6 for close games in the last minute. That last case misses the target for the ranges; the main numbers still show at a quarter second. It should be checked on testers' phones.
- **On a slow connection the ranges arrive late the first time:** about 1.2 seconds at 10 Mbps, 8 at 1.5 Mbps.
- **Every engine change is made twice.** Step 5 adds extra points, the flip view and 200 refits, so this cost grows.
- **200 refits would be about 6 MB and four times the work.** That's too much for a phone as it stands. The port is plain TypeScript, so the same code can run in a Vercel function instead. Step 5 should choose between that, fewer trees per refit, and showing the flip view from the shipped fit alone.

## Added 2026-12-30: the last two minutes

The app also downloads `endgame.bin.gz` (0.9 MB), for one-score games in the last two minutes. That model is a table of 18 MB for each fit. Only one-score leads are kept, and the refits are stored as 12 shared patterns with different amounts of each. Against the full tables, the average answer moves by 0.01 points in the shipped fit and 0.03 in the refits, and by 0.8 at most in the four refits checked.

First answers earlier in the game don't wait for this file, but ranges do. Past games and coach grades use this model too, with [a table for every season's rules](../evals/nfl-past-games-v0.md#the-last-two-minutes).
