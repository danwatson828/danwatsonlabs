# ADR-020: Gamecall links hold the situation, and the server works out the answer for their preview

**Status:** Accepted · **Date:** 2026-12-29

## Context

"Should they have gone for it?" gets settled by sending a link ([PRD](../prd/nfl-decisions.md), section 5). A messaging app unfolds that link into a card without running the page. But the model runs in the browser ([ADR-018](018-gamecall-runs-in-the-browser.md)), so something else has to know the answer.

## Options for the card's answer

| Option                                             | Good                          | Bad                                                                           |
| -------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------- |
| Put the answer in the link                         | No server                     | Anyone can edit it, and the card would say it as if the model had             |
| Sign the answer                                    | Can't be edited               | The browser made it, so the server would be signing something it didn't check |
| Save an image or a row when someone shares         | Exact                         | Needs storage and writes, for an app with neither                             |
| Show the situation only                            | No server work                | Leaves out the answer, which is what the PRD asks for                         |
| **Run the same engine in a function for the card** | Always the model's own answer | The engine now also runs on a server, for link previews                       |

## Decision

**A link holds what the reader set, never the answer.** `/call?away=BUF-2026-20-3&home=KC-2026-20-3&…` has every input, readable, plus a version (`apps/gamecall/lib/link.ts`).

**The card is worked out on the server.** `/call` writes the title and description, and `/og` draws the picture. Both run `packages/gamecall-engine` with the shipped fit and all 50 refits, then the same function the page uses to choose the label and wording (`conclude`). A test compares the two for clear, close and unlabelled situations.

**The page still answers in the browser.** People don't wait for the server's answer, and if it fails they get the plain card and a working page.

**The version is for one answer, not the whole app.** It joins four things: a number we raise when the code answers differently, a hash of the packed models, and the spread and total for those two teams. Team strengths move every week in season, so one version for all the data would mark nearly every link as old. When the version doesn't match, the page shows today's answer and says so. Old models aren't kept, as in [ADR-012](012-gameto11-share-links-and-versions.md).

**Links fail kindly.**

- **Damaged or incomplete:** a fresh board and a note. We don't fill in a missing part, because that would show a different situation as the friend's.
- **Readable but impossible:** it opens, and the page says why it can't happen.

## Consequences

- The home page is still static. `/call`, `/og` and `/games` now run on request. That adds a cold start and a small running cost, where ADR-018 had none.
- **Speed, on a Mac:** the first card after a start took 0.6 to 0.7 seconds. Not measured on Vercel. Cards are cached for a day, and the picture's address includes the version, so a new model gets a new picture.
- The functions carry the models and 19 MB of past games, read from disk.
- **Anyone can make the server work out a new situation** by changing the link. Each one costs a fraction of a second. If that's ever abused, add a rate limit.
- The card's font comes from Google Fonts when the card is drawn. If that fails, the card uses a plain font.
- Raise `ANSWERS` when the code answers differently. A test fails if the answers move and it hasn't been updated.
- Changing the link format breaks links already sent. Add to it instead, and give the new part a default. Overtime did this on 2026-12-30: `q=ot` with `drive=first` or `drive=later`. Regulation links didn't change.
