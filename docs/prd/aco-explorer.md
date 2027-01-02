# PRD: MSSP ACO Explorer

**Status:** v1 live; the agent is built but not yet run (see [The agent](#the-agent)) · **Owner:** Dan Watson · **App:** `apps/aco` → aco.danwatsonlabs.com
**Data:** [aco-sources](../data/aco-sources.md) · **Build plan:** [aco-pipeline-plan](aco-pipeline-plan.md)

## Problem

Medicare Shared Savings Program results are public, but CMS releases them as wide yearly CSVs whose units, IDs and definitions change. An ACO can see what it earned. It is much harder to see what it could earn, and which lever would get it there.

## Who it's for

- **Primary:** ACO strategy, finance and analytics leads, and the payer or provider-enablement teams who work with them.
- **Secondary:** health-policy readers and hiring managers evaluating this work.

## Questions it answers

**If this ACO changes utilization, quality, or risk coding, what happens to its net savings?** That is the headline question. It breaks into three:

1. **What could this ACO's value be?** Gross savings and earned payment, in total and per person-year, where that sits among peers, and scenario results with ranges.
2. **Where is the opportunity?** Spend and utilization by category against peers (inpatient, SNF, ED, outpatient, Part B), each sized in dollars.
3. **What matters and what doesn't?** Effect size and uncertainty for each driver, including weak and null results. Controllable levers (admissions, SNF use, ED visits) are kept apart from structural ones (region, risk mix, agreement start, revenue category).

"Net savings" means the ACO's earned payment, or loss owed, after every sharing rule, less an optional program cost the user enters. Medicare's net is shown beside it.

## v1 scope

### Screens

Five sections in the nav: Overview (the year's findings), ACOs (search and the full list), Compare (pick two to four), Insights (the two studies), and Ask when the API is set. An ACO's page has tabs: Summary, Care use, Opportunity, Peers, Payment, Next contract (what each agreement it could sign would pay, `docs/methods/aco-renewal.md`), Quality, Its market. There is no history tab: headline numbers open their own history (with the ACO's peer rank each year), and jargon words open a plain definition.

### Summary

A scorecard, takeaway first: the money (savings rate, paid, kept by Medicare, quality), then care use at a glance (hospital stays, ER visits, ER visits ending in a stay, 30-day readmissions, nursing-facility stays, primary care from a PCP) with each one's percentile and trend since 2014, spending against its target per person and the setting furthest from the median ACO, who it serves (age, dual coverage, a risk score) and its network (doctors, specialists, patients per PCP, hospitals). Each block links to the tab with the detail.

### Care use

Every use figure CMS publishes per ACO, in plain words, grouped as hospital stays (all, acute, rehab, psychiatric, 30-day readmissions, and unplanned stays for people with several chronic conditions through PY2024), the ER (all visits, sent home, ending in a stay, and the shares between them), after the hospital (nursing-facility stays, per hospital stay, length and payment), primary care split by who gave it (doctor, NP or PA, specialist, health center; the four add to the total), and imaging. Then spending per person by setting, who it serves (age, sex, race and ethnicity, dual, disabled, kidney failure, nursing-home residents, and a risk score), and its network (clinicians and sites).

Each figure is compared with one of four groups the reader picks: all ACOs, the 30 with the most similar patients (the case-mix match), a similar contract, or ACOs serving the same state. A percentile is judged only where lower or higher is clearly better; elsewhere it only says how many are below. Where the patient-mix model passed its tests, the figure it expects for people like the ACO's own is shown beside it. Definitions come from the CMS PY2024 data dictionary; CMS's warnings (Measure_484 for ENHANCED and BASIC E ACOs, suppressed small groups) are shown where they apply. Rates aren't adjusted for patient mix except the two CMS measures, which CMS adjusts.

### Opportunity

The levers (admissions, nursing-facility stays and length of stay, ER visits, plus quality and risk coding), each with its worth under the payment rules and the common ways ACOs work on it. Below them, what the work would cost two ways, staff-led or software- and AI-assisted, with yearly cost, what the ACO keeps after it, return on cost, payback and break-even. Costs aren't in CMS's files: staff pay defaults to BLS median registered-nurse pay plus 30%, and staffing ratio, software price and setup are labelled placeholders the reader changes.

### ACO list

Filter by performance year, track, risk model, revenue category, size, state, earned or owed, and quality standard met. Every ACO is in one list that scrolls, with search, sort and filters pinned above it.

### ACO detail

- Benchmark vs. actual spend, in total and per person-year.
- Savings/losses waterfall: gross, against the minimum savings or loss rate, then earned or owed.
- Quality score and whether the standard was met.
- Trend by performance year, with a visible break wherever a definition changed.
- Source file and performance year on every metric.

### Scenario panel (on the detail page)

Three levers, used singly or together. Each result shows baseline → new net savings, a range, and the rule that limited it.

| Lever       | User changes                                        | What the rules do                                                                                                                                            |
| ----------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Utilization | Admissions, SNF stays and length of stay, ED visits | Changes spend, so savings, then MSR and sharing rules                                                                                                        |
| Quality     | Total quality score                                 | A threshold: above the standard, a higher score adds nothing to the sharing rate. Below it, the rate scales down or goes to zero. ENHANCED losses also scale |
| Risk coding | Documented risk by enrollment type                  | Raises the benchmark up to CMS's growth cap. Does not change spend, and diagnoses affect the next year's score                                               |

Scenarios hold everything else fixed. They are not forecasts. The risk lever is about accurate, complete documentation, and says so.

### Drivers

The statistical results behind "what matters": effect sizes, intervals, sample, years, and the drivers that showed nothing. Associations, not proof of cause. Each driver is fit four ways, because a few extreme ACOs can make or hide a link (`docs/methods/aco-drivers.md`). This page and the case-mix page open each section with its finding in plain words, and fold how it was tested away.

### Compare

Two to four ACOs, each ranked against peers the reader picks (country, similar contracts, similar patients), whether they serve similar people, and what matching the best of the group would be worth. Warns when years or methodology differ.

### List: upside

The front page opens by saying what an ACO is, then shows every ACO's savings rate and what catching up is worth to the typical ACO at its peers' median, top quarter and best tenth. The list draws 25 rows at a time, and phones get cards.

Each ACO's change in net savings if it reached its peers' top quarter on use: the smaller of the figure against similar contracts and against similar patients, blank where there is no fair match, beside a reality check that doesn't hold the benchmark fixed.

## The agent

Built, and not yet run with a model: there are no recordings and no scores. How it works: [ADR-005](../adr/005-aco-agent-loop.md).

Answers plain-language questions by calling typed, read-only tools over the clean dataset and the same scenario engine. It never does arithmetic itself.

- Cites CMS file, performance year and field, and shows the numbers it used.
- Adds the caveat when a question crosses a definition break.
- Withholds an answer if code can't trace every figure in it to a tool result.
- Declines forecasts, causal claims beyond the documented model, advice on upcoding, and beneficiary-level questions.
- The page (`/ask`) shows the answer, each figure with its source, the caveats, the steps, and for recorded answers the grade. It exists only where an API is configured.
- Calls `services/api` only. Replay is the default mode ([ADR-002](../adr/002-ai-modes.md)).

### How we'll evaluate it

[75 questions](../evals/aco-qa/README.md), with gold answers computed in code, not by a model: lookup, compare, trend across a definition break, ranking, summary, scenario, definitional, and must-refuse. How the agent reaches the data and the engine: [ADR-004](../adr/004-aco-agent-access.md).

| Check                                          | Proposed gate |
| ---------------------------------------------- | ------------- |
| Number matches gold after rounding             | ≥ 95%         |
| Correct file, year and field cited             | 100%          |
| Refuses what it should, answers what it should | ≥ 95%         |
| Numbers not returned by a tool                 | 0             |
| Required caveat present                        | ≥ 95%         |

A rubric judge grades prose only, with hand spot-checks. Replay recordings double as regression fixtures.

## Peers and targets

The ACO page leads with standing, not figures.

- **Peers are the reader's choice:** any mix of track family, revenue category, size band, shared service-area state and benchmark-rules era, or the whole country. Default is the first three. The page names the rule, the count and every peer. Under ten peers, no percentile. ACOs that left mid-year are never peers.
- **Percentile:** share of peers the ACO does better than, ties counting half; 100 is best. Rounded down. Primary care visits, outpatient and Part B spend get a standing but no judgment, because neither direction is better on its own.
- **Case mix:** nothing is adjusted unless a model earns it, by rules in `docs/methods/aco-case-mix.md`. Default is published rates against similar contracts. Also offered: the 30 ACOs whose people are most alike (age, sex, dual, disabled, ESRD, institutionalized), rates as published; and modeled, only where a model passed. Today that is ED visits and the spend measures. HCC scores predict cost, and earned no place in any use measure. Each measure shows its percentile on all three with an 80% range, and says when they disagree by more than 25 points. Proof, failures included: `/case-mix`. Race and geography are not inputs.
- **The area it serves:** each ACO's admissions, SNF stays and SNF length of stay beside the rate for everyone in Original Medicare in its counties, both against the typical ACO. Context only: no percentile, peer, target or dollar uses it, and no share of a gap is put down to the area. Only measures that passed `docs/methods/aco-market.md`, decided by the pipeline. PY2025 uses 2024 counties and says so. ACOs outside the tested population get a reason instead.
- **Targets:** the peer median, 75th or 90th percentile rate, any percentile per lever, or the best tenth of one-year improvements. Each shows how many ACO-years moved that far against the national median change. At the top quarter, each lever also says how many ACOs that far behind reached it later and how many left, by rules in `docs/methods/aco-gap-closing.md`. A preset never worsens a lever. Risk coding has no peer target, so the tool never suggests coding like the highest coders.

## Out of scope

- PHI, beneficiary-level and provider-level restricted files.
- ACO REACH, Next Generation and Pioneer.
- Rebuilding historical benchmarks from claims, or forecasting future benchmarks.
- Replacing CMS financial reconciliation.
- Individual quality-measure scenarios (v1 takes the total score).
- Provider or patient-level recommendations.
- Accounts, saved views, live refresh.

## Success measures

- Payment engine reproduces CMS earned payments within 0.5% for at least 99% of PY2022–25 savers, with every exception explained.
- A reader can find an ACO's largest lever, its dollar range and its limiting rule in under two minutes. _(Needs a usability check.)_
- Every number on screen traces to a file, year and field.

## Open questions

Definitions are accepted and listed in the [pipeline plan](aco-pipeline-plan.md#definitions). Utilization offsets were tested against county data and published studies and stay an assumption: [returning care](../methods/aco-returning-care.md).
