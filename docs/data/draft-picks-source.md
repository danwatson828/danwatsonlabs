# NBA draft pick data sources

Rules: [draft-picks](../cba/draft-picks.md). Model: [draft-value-v0](../evals/draft-value-v0.md).

Two files feed the draft pages and the picks in the trade lab:

| File                          | What                                                                                                                                            | Pipeline                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `data/nba/draft_picks.json`   | Who owns each of the 420 picks in the 2027-2033 drafts, and on what terms                                                                       | `pipelines/nba/picks_export.py`         |
| `data/nba/draft_history.json` | What every pick in the 2003-2022 drafts produced in its first four seasons, and (`recent`) who went where in later drafts, for the rookie prior | `pipelines/nba/draft_history_export.py` |

## Pick ownership: Spotrac

| What    | Value                                                                                                                          |
| ------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Source  | [Spotrac, NBA future draft picks](https://www.spotrac.com/nba/draft/future): one public page, every team and year, both rounds |
| License | None stated. Used for the normalized facts only (who holds a pick, on what terms). The raw page stays in a git-ignored cache   |
| As of   | 2026-12-07. The file records the hash of the page it was parsed from                                                           |
| Fetch   | One request with a generic User-Agent, cached under `pipelines/nba/.cache/picks/`. `--refresh` fetches it again                |

Each pick's short phrase on the page ("Owed to SAS", "Rights: DAL, CHA | If 1-2 | If 3-30", "More favorable of BKN and DAL to WAS then other to DET") is parsed into terms the rules engine can resolve once the draft order is known:

| Terms       | First round | Second round | Meaning                                                                    |
| ----------- | ----------: | -----------: | -------------------------------------------------------------------------- |
| own         |         114 |           63 | The team keeps it                                                          |
| owed        |          22 |           70 | Goes to another team outright                                              |
| split       |           9 |            3 | Protected: who gets it depends on where it lands                           |
| swap        |          22 |            4 | One team may take the other's pick when it's better                        |
| pool        |          19 |           44 | Several teams' picks ranked and handed out by rank                         |
| conditional |           1 |            0 | Conveys only if an earlier pick did or didn't                              |
| frozen      |           4 |            0 | Second-apron penalty: can't be traded                                      |
| forfeited   |           5 |            0 | Taken away by the league                                                   |
| complex     |          14 |           26 | Multi-team webs the parser doesn't follow; valued with a best-guess holder |

So 196 of 210 first-round picks are modeled exactly. The 14 complex ones are genuine multi-team webs (2027 LAC/OKC/DEN, 2028 CLE/ATL/UTA/LAL, 2028 BKN/PHI/PHX/WAS, 2030 SAS/DAL/MIN/CHA, MIL/MIA/POR). The app marks them "rough". Rolling protections ("top-4 in 2027, top-2 in 2028, else unprotected") follow the `unlessSettled` chain year by year.

### Checks

- The run stops unless every team, draft and round has exactly one entry for the team's own pick (30 × 7 × 2 = 420).
- `pipelines/tests/test_nba_picks_export.py` (18 tests) parses each kind of phrase: owned and owed, frozen and forfeited, protection split by slot, owed to two teams by range, rolling protection, conditional on an earlier pick, swaps and protected swaps (holder named on both sides), pools merged into places, and pools with conflicting statements falling back to complex. One test covers draft history counting picks who never played.
- Spot checks against the page: DAL 2027 first split 1-2 / 3-30 with CHA; BOS 2028 first swappable by SAS only at 2-30; CLE/MIN/UTA 2027 pool (best to MEM, middle to UTA, worst to PHX); MIA's 2027 → 2028 conditional to CHA; DEN's rolling protection to OKC (live in 2028 only 2% of the time).
- A pool whose original team isn't one of its members is marked complex rather than guessed.

### Sources considered and not used

- **RealGM** draft pick pages: refused automated requests (HTTP 403, 2026-12-07). Dropped, no workaround.
- **Tankathon**: the future picks page returned 404, and team pages cover only the next draft.

## Draft history: NBA Analytics snapshot

| What   | Value                                                                                                     |
| ------ | --------------------------------------------------------------------------------------------------------- |
| Source | BallDontLie box scores and player draft records, via the NBA Analytics database snapshot (read-only)      |
| Range  | 2003-2022 drafts, 1,175 picks. Each pick's first four seasons, so the 2022 draft is the last one complete |
| Fields | Draft, slot, player; for each of four seasons, regular-season games and Game Score per game               |

A pick who never played is four seasons of nothing, not dropped, so busts count. Slots that weren't used (forfeited picks) are missing, which is why there are fewer than 1,200 picks.

## Refresh

By hand, before the draft and after the trade deadline: `uv run python -m nba.picks_export --refresh`, rerun the tests, and redo the spot checks. Draft history changes once a year, when another draft completes its fourth season.
