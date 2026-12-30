# danwatsonlabs

Monorepo for [danwatsonlabs.com](https://danwatsonlabs.com): personal site plus four demos.

- **MSSP ACO Performance Explorer** (`apps/aco`): Medicare Shared Savings Program results from CMS public data.
- **NBA Front Office Hub** (`apps/trades`): trades checked against the CBA, then payroll, player value and projections.
- **Game to 11** (`apps/gameto11`): any two NBA players, one-on-one to 11, and why.
- **Fourth Down** (`apps/gamecall`): what each NFL call does to the chance of winning, with ranges.

```sh
pnpm install && pnpm dev                      # web :3000, aco :3001, trades :3002, gameto11 :3003, gamecall :3004
cd services/api && uv run fastapi dev app/main.py
```

See [`CLAUDE.md`](./CLAUDE.md) for layout, commands, and conventions, and [`docs/`](./docs) for PRDs and ADRs.
