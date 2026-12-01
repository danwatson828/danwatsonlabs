# packages/cba-rules

Pure TypeScript NBA CBA rules engine used by apps/trades (and, later, services/api).

- **Tests first.** Every rule (salary matching, aprons, hard caps, aggregation, trade
  restrictions) starts as a failing Vitest test citing the CBA article/section it encodes.
- No I/O, no framework imports, no network. Inputs in, verdicts out.
- Verdicts explain themselves: return the rule that failed and the numbers involved, not just a boolean.
- Types mirror `pipelines/nba/contracts_template.csv`. Change both together.
- Commands: `pnpm --filter @dwl/cba-rules test`, `... test -- --watch`.
