# @dwl/mssp-rules

Pure TypeScript payment engine for the Medicare Shared Savings Program, PY2022–25: `runScenario` applies the utilization, quality and risk-coding levers, and `calculatePayment(input)` returns the ACO's net savings (or loss owed), Medicare's side, and the rule that decided it.

Rules: CMS methodology spec v14 section 4.3 (a PY2026 edition; the order of steps is checked against PY2022–25 results below) and 42 CFR 425.605, 425.610, 425.652(b)(5), 414.1415(c)(3)(i). Worked examples from the spec are tests.

## Checked against CMS

`golden.test.ts` replays all 1,883 ACO-years in `data/aco`. 1,877 match within 0.5% (or $100). The other six are named in the test:

- Five BASIC losses that the engine overstates. The likely cause is the revenue-based loss limit; CMS doesn't publish participant revenue. Such results carry `lossLimitBasis: "benchmark_only"`.
- One mid-year termination (A1080, PY2022), which isn't modelled.

Losses are compared before disaster relief: CMS publishes that reduction in dollars, and the share behind it isn't public.

## Not modelled

Advance investment recoupment, PC Flex settlement, mid-year termination, and recomputing the guardrail. The guardrail flag is an input because the three-way and two-way update factors aren't in the results files.

A November 2026 amendment (91 FR 71701) wasn't read; check it before adding PY2026 or later.
