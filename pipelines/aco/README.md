# pipelines/aco

Ingests CMS Medicare Shared Savings Program ACO public use files for `apps/aco`. Public, aggregate data only, no PHI.
Plan: `docs/prd/aco-pipeline-plan.md`. Sources and definition changes: `docs/data/aco-sources.md`.

Built so far: source list, hash-checked downloads, and a catalog check. Run from `pipelines/`:

| Command                                        | What it does                                                                      |
| ---------------------------------------------- | --------------------------------------------------------------------------------- |
| `uv run python -m aco.download`                | Fetch to `aco/data/raw/` (gitignored). Fails if a file differs from its pin       |
| `uv run python -m aco.download --accept-update` | Re-pin on purpose. The old hash is kept in the lock file's `history`             |
| `uv run python -m aco.check`                   | Compare the CMS catalog with `sources.toml`. Exits 1 on new or replaced files     |

The crosswalk isn't in the catalog, so `check` can't see it change. `download` can, but only when it refetches (delete
the local copy first).

The roster files include named contacts, emails and phone numbers. They stay in the raw folder; those columns must never reach clean outputs.
