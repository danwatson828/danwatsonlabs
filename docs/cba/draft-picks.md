# Draft picks: the lottery, who gets each pick, and the Stepien rule

How the draft order is set, who ends up with each pick once it is, and which picks a team can trade. The engine is `packages/cba-rules/src/draft.ts`, tested in `draft.test.ts` (23 tests). Pick data: [draft-picks-source](../data/draft-picks-source.md). Value model: [draft-value-v0](../evals/draft-value-v0.md).

**Sources.** The lottery and draft order are NBA rules, not the CBA: the 2019 lottery reform, as published on NBA.com ("Draft lottery odds"). The Stepien rule and the seven-year limit are in the NBA By-Laws (Art. VII), which aren't public. The rules here follow their published summaries: [RealGM's CBA Encyclopedia](https://basketball.realgm.com/analysis/cba-encyclopedia) and [Hoops Rumors' glossary](https://www.hoopsrumors.com/glossary/stepien-rule). Frozen picks are CBA Art. VII §2(f), the second-apron penalty.

## Lottery and order

| #   | Rule                                                                                                                                   | Source           | Test example                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------- |
| L1  | The 14 teams that miss the playoffs (play-in losers included) draw for picks 1-4 with 140, 140, 140, 125 … 5 combinations out of 1,000 | NBA, 2019 reform | The three worst records: 14.0% each at No. 1                     |
| L1  | After four draws, the rest of the lottery picks in record order, so the worst team falls no further than No. 5                         | NBA, 2019 reform | Worst team: 14.0, 13.4, 12.7, 12.0, then 47.9% at 5              |
| L2  | Picks 15-30 go to playoff teams from the worst record up, even if a lottery team had a better record                                   | NBA              | A playoff team with a worse record still picks after the lottery |
| L2  | The second round is record order, worst first                                                                                          | NBA              | Slots 31-60                                                      |

## Who gets each pick (P1)

Once the order is known, `resolveDraft` walks each pick's terms:

| Terms          | Resolves to                                                                          | Test example                                            |
| -------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| own, frozen    | The original team                                                                    | BKN keeps a frozen first                                |
| owed           | The team it's owed to                                                                |                                                         |
| forfeited      | Nobody; the slot is skipped                                                          |                                                         |
| split          | Whoever's range the slot falls in (a protected pick)                                 | DAL keeps 1-2; CHA gets 3-30                            |
| split, rolling | Same, but once it conveys, later years' entries stay with the original team          | After DEN conveys to OKC, later years stay with DEN     |
| conditional    | Conveys only if an earlier pick did (or didn't) go to a named team                   | MIA to CHA in 2028 only if 2027 didn't convey           |
| swap           | The holder takes the other team's pick when it's better (optionally only in a range) | SAS swaps for BOS's 2028 first only if it's 2-30        |
| pool           | The members' picks are ranked by slot and handed out by rank                         | CLE, MIN, UTA: best to MEM, middle to UTA, worst to PHX |

## Which picks can be traded

| #   | Rule                                                                                                                                                                       | Source                       | Test example                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | --------------------------------------------------- |
| S1  | **Stepien rule.** A trade can't leave a team without a first-round pick in two straight future drafts                                                                      | By-Laws Art. VII (summaries) | Trading 2028 and 2029 together: not legal           |
| S1  | Any team's first counts, but only one the team is sure to get. A protected pick that might not convey to it doesn't count, and neither does its own pick if it might leave | By-Laws Art. VII (summaries) | Another team's unprotected 2029 first fills the gap |
| S1  | A gap the team already had isn't charged to the trade                                                                                                                      | By-Laws Art. VII (summaries) | Holding only 2027 and 2030, unchanged: legal        |
| S1  | Second-round picks don't count                                                                                                                                             | By-Laws Art. VII (summaries) |                                                     |
| S2  | Picks can be traded at most seven drafts ahead. This season, through 2033                                                                                                  | By-Laws Art. VII (summaries) | The data covers 2027-2033                           |
| F1  | A team over the second apron can't trade its first-round pick seven drafts out ("frozen"). Which picks are frozen comes from the data, not computed                        | CBA Art. VII §2(f)           | `untradable` returns the reason                     |

**In the trade lab.** A pick traded with protection is sure for neither team, so it doesn't fill either side's Stepien gap. A swap leaves both teams a first in that draft, so it changes nothing for the rule.

## Not modeled

1. **Protection that rolls to later years when it's put on in the trade lab.** The pricing tool and the trade lab price one year only. Real deals usually roll unconveyed protection forward.
2. **Pick-for-pick timing.** The Stepien rule is judged on picks held today, not on when each conveys.
3. **The 14 complex first-round webs** (see the data doc). They're valued with a best-guess holder.
4. **Frozen pick drop to No. 30** after a second stint over the second apron (CBA Art. VII §2(f)): the data doesn't say which picks would move.
5. **Draft rights to unsigned players.** Rights held to second-round picks and draft-and-stash players aren't in the data.
