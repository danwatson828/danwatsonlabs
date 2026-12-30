# ADR-019: Past games are worked out ahead of time and served as one small file each

**Status:** Accepted · **Date:** 2026-12-29

## Context

The past-games view ([PRD](../prd/nfl-decisions.md), step 9b) shows the chance of winning before every play since 1999: 7,273 games, 1,186,658 plays and 144,009 graded decisions. Each number has to come from models that never saw that game. Those models aren't the ones the app ships, so the phone can't work the numbers out itself.

## Options

| Option                                      | First visit to a game        | Cost                                                                                     |
| ------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------- |
| **Packed by season in git, split at build** | 3 KB (largest 4 KB)          | 19 MB in the repo                                                                        |
| Work it out in the browser                  | Five more sets of models     | About 8 ms a play on a laptop, so over a second a game and more on a phone               |
| A database or the API                       | A cold start on a quiet site | A service to run and secure, for data that changes once a year                           |
| File storage outside the repo               | 3 KB                         | Keeps git small, but adds an account, a key and an upload step that can fall out of step |

## Decision

**The pipeline writes one packed file a season to `data/nfl/gamecall/games`, and the app's build splits it into a list per season and a file per game.**

- **Small downloads.** A season's list is about 8 KB packed and a game about 3 KB. Nothing loads until it's asked for.
- **No service, key or database.** It's served the same way as the models ([ADR-018](018-gamecall-runs-in-the-browser.md)).
- **The page, the grades and the data stay in step,** because they're committed together.
- **Numbers and our own field names only.** No play descriptions and no full play rows, as the PRD requires. The app writes the sentences.

## Consequences

- The repo's history grows from about 22 MB to about 41 MB. Packed files don't compress against older versions, so **each full rewrite adds another 19 MB**. Rewrite them only when a model changes. A new season alone adds about 0.75 MB.
- The build writes 7,300 files, 83 MB unpacked, into a git-ignored folder. It takes a few seconds.
- **Move to outside storage** if a third full rewrite is needed, or if the host starts refusing the file count.
