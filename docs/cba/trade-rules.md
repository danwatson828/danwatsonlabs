# NBA trade rules for 2026-27 (2023 CBA)

What `packages/cba-rules` must check, one rule at a time. Each rule has its source and a test example that becomes a Vitest fixture. Spec: [PRD](../prd/nba-trade-machine.md).

**Read 2026-12-04.** Rule text comes from the 2023 NBA–NBPA CBA (effective July 1, 2023, through 2029-30). It was first read from [an HTML transcription](https://atlhawksfanatic.github.io/NBA-CBA/basketball-related-income-salary-cap-minimum-team-salary-tax-level-apron-levels-and-designated-share-arrangement.html), then **checked against the official PDF** ([NBPA, dated 6-28-23](https://imgix.cosmicjs.com/25da5eb0-15eb-11ee-b5b3-fbd321202bdf-Final-2023-NBA-Collective-Bargaining-Agreement-6-28-23.pdf), SHA-256 `bf178ca0…f7ab32`) on the same day. Every section cited below was found in the PDF under the same number. Wording was compared for §6(j), the apron rules and table in §2(e), §2(f), §8(e)(1) and §8(g), and the tax rates.

## 2026-27 figures

From the [NBA's release of June 30, 2026](https://pr.nba.com/2026-27-salary-cap/), in effect July 1, 2026:

| Line                | Amount    |
| ------------------- | --------- |
| Salary cap          | $164.961M |
| Minimum team salary | $148.465M |
| Tax level           | $200.428M |
| First apron         | $209.015M |
| Second apron        | $221.686M |
| Non-taxpayer MLE    | $15.044M  |
| Taxpayer MLE        | $6.064M   |
| Room MLE            | $9.366M   |

The release gives figures to the thousand. The tax level matches the CBA formula: 121.5% × $164,961,000 = $200,427,615 (Art. VII §2(a)).

**Derived, not published** (formula from the CBA, inputs above; the league's own figure was not found):

| Figure                             | Formula                                                                                                                                   | 2026-27 value |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Matching add-on (middle band)      | $7.5M × 2026-27 cap ÷ 2023-24 cap ($136.021M, [NBA release](https://pr.nba.com/nba-salary-cap-for-2023-24-season-set-at-136-021-million)) | ≈ $9,095,709  |
| Top of the 200% band (outgoing)    | add-on − $250,000                                                                                                                         | ≈ $8,845,709  |
| Bottom of the 125% band (outgoing) | 4 × (add-on − $250,000)                                                                                                                   | ≈ $35,382,838 |
| Cash limit per team per season     | 5.15% × cap                                                                                                                               | $8,495,491.50 |

The CBA doesn't say how these are rounded. Tests use the formula, not a hard-coded number.

## How to read the examples

Teams are fictional (`EXA`, `EXB`). "Salary" is the 2026-27 salary. "Apron salary" means Apron Team Salary (Art. VII §2(e)(1)), which can differ from the sum of cap hits; examples state it directly. Each example gives inputs and the verdict the engine must return. A verdict is **legal**, **not legal**, or **can't tell** (inputs missing).

---

## A. Salary matching

### A1. Expanded traded player exception (the 200% / add-on / 125% bands)

A team may take back the greater of: (the lesser of 200% of outgoing + $250K, or outgoing + the add-on), or 125% of outgoing + $250K. Players must come in simultaneously. Applies when the team is not barred by the apron rules (A4, B1, B5).

**Source:** CBA Art. VII §6(j)(1)(iv).

**Tests** (EXA below the first apron after the trade):

| Out         | Max in                 | In          | Verdict   |
| ----------- | ---------------------- | ----------- | --------- |
| $5,000,000  | $10,250,000 (200%)     | $10,250,000 | legal     |
| $5,000,000  | $10,250,000            | $10,250,001 | not legal |
| $20,000,000 | ≈ $29,095,709 (add-on) | $29,000,000 | legal     |
| $40,000,000 | $50,250,000 (125%)     | $50,250,000 | legal     |

### A2. Standard traded player exception (one player out)

Trading one player creates an exception of 100% of his salary + $250K. It can bring in one or more players at once or later, within one year of the trade.

**Source:** Art. VII §6(j)(1)(i).

**Test:** EXA trades a $10,000,000 player for nothing on Nov 1, 2026. It may acquire up to $10,250,000 by Nov 1, 2027 (subject to B3). Acquiring $10,300,000 with this exception alone → not legal.

### A3. Aggregated standard traded player exception (two or more out)

Two or more players out may bring back 100% of their combined salary + $250K, simultaneously only.

**Source:** Art. VII §6(j)(1)(ii).

**Test:** EXA sends out $6,000,000 + $4,000,000 and takes back $10,250,000 → legal. A $10,250,001 return under this exception → not legal (A1 may still allow it if EXA is below the first apron).

### A4. Over the first apron after the trade: no $250K

If the team's apron salary after the trade would be over the first apron, the $250K allowance in A1, A2, A3 and A5 drops to $0. Combined with B1 (no expanded exception), such a team can take back at most 100% of outgoing salary.

**Source:** Art. VII §6(j)(3); Transaction Restrictions Table row E, Art. VII §2(e)(4).

**Test:** EXA apron salary after trade $210,000,000 (over $209.015M). Out $10,000,000, in $10,100,000 → not legal. In $10,000,000 → legal.

### A5. Teams under the cap: room + $250K

A team under the cap may take in salary up to its room + $250K. It can't combine that with a traded player exception in the same trade. It may instead trade using A1. It may use the standard or aggregated exception (A2, A3) only if it is under the cap by less than the amount of its exceptions; otherwise those aren't available to it.

**Source:** Art. VII §6(j)(1)(v), §6(j)(2) and §6(n)(1).

**Test:** EXA team salary $150,000,000, so room is $14,961,000. With nothing out, it takes in $15,211,000 → legal; $15,211,001 → not legal under room. (Whether outgoing salary is removed before room is measured is not stated in the text; see Not verified.) A team $961,000 under the cap with the taxpayer MLE used, trading one $10,000,000 player for $10,200,000 → "can't tell": only the standard exception would allow it, and the §6(n)(1) test isn't modeled yet.

### A6. Unprotected salary doesn't count out

When a team builds a traded player exception, an outgoing player's salary is cut by the unearned part that isn't fully protected. From January 8 through the end of the regular season, salary is treated as fully protected.

**Source:** Art. VII §6(j)(6).

**Test:** EXA trades a $2,000,000 player with $0 guaranteed. On Dec 1, 2026 he counts $0 as outgoing salary. On Jan 9, 2027 he counts $2,000,000.

---

### A7. Which exception the trade uses

When more than one exception would cover the incoming salary, the team uses the least restrictive one that fits: room, then the standard exception (one player out), then the aggregated one (two or more out), then the expanded one. The order matters because the expanded exception hard-caps the team at the first apron and aggregating hard-caps it at the second (B-rules, Art. VII §2(e)(4) rows E and H). The maximum reported is still the most generous option, so a user can see how much more they could take back.

**Source:** Art. VII §6(j)(1)(i), (ii), (iv) and Art. VII §2(e)(4).

**Tests:**

| Out                     | In          | Uses                                   |
| ----------------------- | ----------- | -------------------------------------- |
| $30,300,000 (1)         | $30,000,000 | standard, no hard cap                  |
| $10,000,000 (1)         | $10,250,000 | standard                               |
| $10,000,000 (1)         | $10,250,001 | expanded (hard cap at the first apron) |
| $6,000,000 + $4,000,000 | $9,000,000  | aggregated                             |

## B. Apron restrictions and hard caps

### B1. First-apron transactions

A team can't do these if its apron salary after the deal would be over the **first apron**: use the bi-annual exception (A), use the non-taxpayer MLE (B), acquire a player in a sign-and-trade (C), sign a waived player who earned over the non-taxpayer MLE (D), use the expanded exception (E), or use a standard exception after the season in which it arose (F).

**Source:** Art. VII §2(e)(2)(i) and Transaction Restrictions Table rows A–F, §2(e)(4).

**Test:** EXA apron salary after trade $209,100,000, using A1 → not legal. Same trade at $208,900,000 → legal.

### B2. Second-apron transactions

A team can't do these if its apron salary after the deal would be over the **second apron**: use an aggregated exception (H), pay cash in a trade (I), use an exception created by a sign-and-trade (J), or sign with the taxpayer MLE (K).

**Source:** Art. VII §2(e)(2)(i); table rows H–K, §2(e)(4).

**Tests:** EXA apron salary after trade $222,000,000 sends out $8,000,000 + $7,000,000 for one $14,000,000 player → not legal (row H). EXA at $222,000,000 sends $1,000,000 cash → not legal (row I).

### B3. Using a restricted transaction caps the team for the season

A team that does any table transaction can't have apron salary above that row's apron for the rest of the season. After the regular season ends, rows E–J also look at the next season's apron salary, with options assumed exercised.

**Source:** Art. VII §2(e)(2)(i)–(ii) and §2(e)(3).

**Test:** In November EXA uses A1 at apron salary $205,000,000. In January a trade would take it to $209,100,000 → not legal.

### B4. Taxpayer MLE users

A team that signed anyone with the taxpayer MLE this season can't do rows A–F (so no expanded exception).

**Source:** Art. VII §2(e)(2)(iii)(B).

**Test:** EXA signed a player with the taxpayer MLE in July 2026. In December it tries a trade under A1 → not legal. Same trade under A3 at 100% + $250K, below the first apron → legal.

### B5. Second apron frozen first-round pick

A team over the second apron as of its last regular-season game can't trade its first-round pick seven drafts later. If it's over again in two of the next four seasons, that pick drops to the end of the first round.

**Source:** Art. VII §2(f)(1)–(2).

**Test:** EXA is a Second Apron Team in 2026-27 → trading its 2034 first → not legal. (Per the CBA's own example, 2024-25 → 2032.)

---

## C. Aggregation limits

### C1. Two months before re-aggregating

A player acquired with an exception can't be combined with other salary in a trade for two months. Exception: if he was acquired on or before Dec 16, he can be combined from the day before the deadline.

**Source:** Art. VII §6(j)(4)(i).

**Tests:** EXA acquires P on Nov 20, 2026. Aggregating P on Jan 10, 2027 → not legal. On Jan 20, 2027 → legal. EXA acquires Q on Dec 10, 2026. Aggregating Q on Feb 10, 2027 (the day before the deadline) → legal.

### C2. Minimum-salary players in 3-for-fewer trades

Outside Dec 15 through the deadline, a team combining three or more players for fewer players back can include at most one minimum-salary player.

**Source:** Art. VII §6(j)(4)(ii).

**Tests:** On Nov 1, 2026, EXA sends three players (two on the minimum) for one → not legal. Same trade on Dec 20, 2026 → legal.

---

## D. Who can be traded when

### D1. Newly signed free agents

A free agent can't be traded until the later of three months after signing or Dec 15. A Bird-rights re-signing above the cap with a raise over 120% waits until the later of three months or Jan 15 (not if the new deal is a bare minimum).

**Source:** Art. VII §8(d)(ii)–(iii).

**Tests:** Signed July 6, 2026 → tradable Dec 15, 2026. Signed Oct 1, 2026 → tradable Jan 1, 2027. Bird re-sign, team over the cap, raise of 150%, signed July 6 → tradable Jan 15, 2027.

### D2. Draft picks and two-way signings

A drafted rookie on a standard contract, or a two-way signing, can't be traded for 30 days.

**Source:** Art. VII §8(d)(i).

**Test:** Signed July 10, 2026 → not tradable July 30; tradable Aug 9, 2026.

### D3. Extensions

A player who signs a five-season extension, or one with raises above what extend-and-trade allows, or a renegotiation, can't be traded for six months. After a designated veteran extension or contract, one year.

**Source:** Art. VII §8(f)(i)–(ii).

**Tests:** Five-season extension signed Oct 1, 2026 → not tradable before Apr 1, 2027 (so not before the deadline). Designated veteran extension signed Aug 1, 2026 → not tradable before Aug 1, 2027.

### D4. One-year contracts with Bird rights need consent

A player on a one-year deal (or with only an option year after) who would have Bird or Early Bird rights at the end can't be traded without his consent, unless he waived it at signing.

**Source:** Art. VII §8(b).

**Test:** Player on a one-year deal, would be a Qualifying Veteran Free Agent → verdict "needs player's consent", not "legal".

### D5. No trades after the deadline in a contract's last season

A player can't be traded after the deadline in the last season of his contract, or in a season that could be his last because of an option.

**Source:** Art. VII §8(c).

**Test:** On June 20, 2027, EXA trades a player whose contract ends in 2026-27 → not legal. Same for a player with a 2027-28 player option.

### D6. Trade deadline

**2026-27 deadline: Feb 11, 2027.** Source: [NBA.com key dates](https://www.nba.com/news/key-dates) (updated Dec 1, 2026; time of day not stated there).

**Test:** A trade dated Feb 12, 2027 (in season) → not legal.

---

## E. Cash, rookies, rosters

### E1. Cash limit

A team may pay, and separately receive, up to 5.15% of the cap in cash across all trades in a season. Paid and received aren't netted. Paying cash is also a row I transaction (B2).

**Source:** Art. VII §8(a).

**Test:** EXA receives $5,000,000 in October and $4,000,000 in December: $9,000,000 received > $8,495,491.50 → not legal.

### E2. Rookie extension "poison pill"

A rookie-scale contract that has been extended, traded before the extension starts: for the receiving team's "Room", this season's salary counts as the average of this season and every extension year. The CBA defines Room to include the traded player exceptions (Art. I §1(kkk)), so the average applies to the receiving team's salary matching, not only to cap space.

**Source:** Art. VII §8(g); Art. I §1(kkk).

**Test:** Salary $10,000,000 this season; four-year extension at $30,000,000 a year. For the receiving team's matching or cap space: ($10M + $120M) ÷ 5 = $26,000,000. Sending team uses $10,000,000.

### E3. Roster size

In the regular season a team carries 14 or 15 players (12 or 13 for up to two weeks at a time and 28 days in all). Each two-way player on the active or inactive list raises both limits by one. Out of season, up to 21 including two-way.

**Source:** CBA Art. XXIX §2.

**Test:** In season EXA has 15, takes in 3 and sends out 2 → 16 → "needs a roster move", not "legal".

### E4. Sign-and-trade (out of v1)

Allowed only if the player finished last season with the team, the deal is 3–4 seasons, not signed with the non-taxpayer or room MLE, first season fully guaranteed, signed before the regular season, and the acquiring team has Room for the first-year salary. Room includes cap space or an exception such as a traded player exception (Art. I §1(kkk)). The acquiring team is hard-capped at the first apron (row C).

**Source:** Art. VII §8(e)(1); Art. I §1(kkk); table row C.

**Test:** A 2-season sign-and-trade → not legal.

### E5. Re-acquiring a waived player (out of v1)

If the team that receives a player waives him, the team that traded him can't sign or claim him until the earlier of one year after the trade or the July 1 after his contract ends.

**Source:** Art. VII §8(h).

---

## Not verified

These are not in the engine's "legal" path until checked. Where they matter, the engine returns "can't tell" or "not checked".

**Settled by the official PDF (2026-12-04):** every section number cited above; the wording of §6(j), §2(e), §2(f), §8(e)(1) and §8(g); the 2025-26 tax-rate change; sign-and-trade condition (vii) and the poison pill, both through the definition of Room (Art. I §1(kkk)). One citation was wrong and is fixed: the taxpayer-MLE limit is §2(e)(2)(iii), not §2(e)(3).

1. **Derived 2026-27 figures.** The add-on, band edges and cash limit are computed from the formula. No league figure was found, and rounding isn't stated.
2. **Room trades with outgoing salary.** Whether a team under the cap measures room before or after its outgoing salary leaves isn't stated in §6(j)(1)(v). The PDF wording matches the transcription.
3. **Below-cap teams and the standard exception.** §6(n)(1) lets a team under the cap use it only if it's under by less than its exceptions. The engine doesn't test that yet; it answers "can't tell".
4. **Draft-pick rules outside the CBA.** The ban on trading firsts in back-to-back future drafts (the "Stepien rule") and the seven-years-out limit come from NBA rules, not the CBA. No primary text was read. Not in v1 checks.
5. **Which teams have frozen picks.** B5 depends on which teams were Second Apron Teams in 2024-25 and 2025-26. No source checked.
6. **Apron Team Salary.** It adds items cap-hit tables don't carry: some bonuses, cap holds, qualifying offers. Data built from cap hits will be close but not exact.
7. **Deadline time.** NBA.com gives the date only. The engine treats deadline day itself as before the deadline.
8. **"Three months" (or "two months") from the 29th–31st.** The CBA doesn't say what three months after Nov 30 is. The same goes for the two-month aggregation wait (C1). The engine uses the last day of the shorter month (Feb 28, 2027). Article XLII §2 says time periods count calendar days and only deadlines move off weekends, so waiting periods aren't moved.
9. **No trades between the deadline and the end of the season.** That freeze is an NBA rule, not in the CBA's §8, and wasn't read. The engine only applies §8(c) (expiring contracts) after the deadline.
10. **Later changes.** The PDF is dated June 28, 2023. No amendment or side letter after that was searched for in depth.
