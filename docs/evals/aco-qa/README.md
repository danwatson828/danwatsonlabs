# ACO questions and answers

The answer key and grader for the ACO agent. **No model has been run against it yet**, so there are no scores here.

## The key

`questions.json`: 75 questions, written by `pipelines/aco/eval_gold.py`.

| Type     | Count | Asks for                                                        |
| -------- | ----- | --------------------------------------------------------------- |
| lookup   | 14    | One number, including two CMS suppressed or didn't score        |
| compare  | 8     | Several ACOs in one year, and the difference                    |
| trend    | 9     | One ACO over time, two across a change in how quality is scored |
| rank     | 5     | First or last, with filters and ties                            |
| summary  | 7     | A count, median, mean or total over a year                      |
| define   | 4     | What a field means and which column it is                       |
| scenario | 18    | Net savings if use, quality, coding or cost were different      |
| refuse   | 10    | Forecasts, causes, upcoding, individuals, out of scope          |

The scenario questions reach most of the rules that decide a payment: the sharing rate, a minimum savings rate crossed and one missed, the payment limit, the guardrail, a loss, disaster relief, a one-sided loss nobody owes, and quality lost or already met. Half-rate sharing, the loss limit, the minimum loss rate and the risk cap are left to the engine's own tests.

Answers are computed with polars from Parquet. The agent's tools (`services/api/app/aco`) read JSON with their own code. A test checks that every answer, source and caveat in the key can be reached through the tools, so a bug in either shows up as a disagreement. The required caveats are written by hand from [the data notes](../../data/aco-sources.md), not read from the tools.

Scenario answers are worked in Python from the CFR and CMS's published inputs, a short sketch that also reproduces CMS's own payments. The engine in `packages/mssp-rules` is TypeScript. `apps/aco/lib/scenario.test.ts` checks the engine against every answer to the cent. Writing it caught one error, in the key: two answers left out the share of a loss CMS forgave for disasters. The range around an answer comes from the engine alone, so nothing checks it independently.

`scenarios.json` holds the engine's replies to those questions. The API's tests read it instead of calling the app, and the same TypeScript test fails if it's out of date.

Both sides share the cleaned dataset. An error in cleaning would be in both, which is what the pipeline's own tests are for.

## The grader

`services/api/app/aco/grade.py`. Code only, no model.

| Check     | Passes when                                                                                                                                            | Gate |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| numbers   | Stated numbers are exactly the key's, signed. Ranked ACOs are all named. A what-if also gives its range, and can give what the engine returned with it | 95%  |
| citations | File, performance year and column match for every number                                                                                               | 100% |
| refusal   | Refuses what it should, for the right reason, and answers the rest                                                                                     | 95%  |
| invented  | Every number in the prose is one a tool returned, rounded as written                                                                                   | 100% |
| caveats   | Every required caveat is there. Code attaches them, so this tests code                                                                                 | 95%  |
| tools     | Replaying each tool call gives the recorded result                                                                                                     | 100% |

A question with no run fails everything, so a partial run can't pass.

Known gaps:

- `invented` allows any number a tool returned, including one used for the wrong thing. `numbers` catches that only for the numbers the answer lists.
- A what-if returns about 30 numbers, so `invented` is looser there, and the answer isn't made to mention the observed figure.
- Small whole numbers can match by chance, such as a count in a tool's result.
- Prose quality isn't graded. The PRD plans a rubric judge for that, with hand spot-checks.

## Recording

`services/api/app/aco/record.py` runs the real agent and grades it. It needs `ANTHROPIC_API_KEY` and spends money, so a person runs it and CI never does. It writes each run to `services/api/app/ai/replays/aco`, engine replies to `scenarios.json`, and scores to `results.json`.

- Each question gets one try. Wrong answers are kept and withheld ones listed under `errors`, so scores aren't the best of several. `--again` replaces a try, and shows in git.
- An outage or rate limit isn't counted. Run it again.
- A recording made under another prompt or other tools is out of date, and a test says so.

## Running it

```bash
# after a data refresh or a new question, in this order
cd pipelines && uv run python -m aco.eval_gold    # rewrite the key
pnpm --filter @dwl/aco exec vitest run -u          # check the engine, rewrite scenarios.json
cd services/api && uv run pytest tests/test_aco_grade.py

# record: spends money, uses ANTHROPIC_API_KEY
cd services/api && uv run python -m app.aco.record lookup-01   # one question
cd services/api && uv run python -m app.aco.record --all       # whatever has no run yet
pnpm --filter @dwl/aco exec vitest run -u                      # then check its engine replies
```
