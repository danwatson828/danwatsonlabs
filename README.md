# danwatsonlabs

Monorepo for [danwatsonlabs.com](https://danwatsonlabs.com): personal site plus two demos.

- **MSSP ACO Performance Explorer** (`apps/aco`): Medicare Shared Savings Program results from CMS public data.
- **NBA Front Office Hub** (`apps/trades`): trades checked against the CBA, then payroll, player value and projections.

```sh
pnpm install && pnpm dev                      # web :3000, aco :3001, trades :3002
cd services/api && uv run fastapi dev app/main.py
```

See [`CLAUDE.md`](./CLAUDE.md) for layout, commands, and conventions, and [`docs/`](./docs) for PRDs and ADRs.
