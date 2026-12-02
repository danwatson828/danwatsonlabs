# apps/web: danwatsonlabs.com

Personal site and home for the "How I built it" case studies (`/projects/[slug]`). Design spec: `docs/design-brief.md`.

- Deployed on Vercel at the root domain. Dev: `pnpm --filter @dwl/web dev` (port 3000).
- Copy lives in `content/` (TS data and MDX), never in components.
- To add a project: one entry in `content/projects.ts` plus `content/projects/<slug>.mdx`.
- The aco and trades footers link to `/projects/<slug>` here, so don't rename or remove slugs without redirects.
  Old `/builds/*` URLs redirect in `next.config.ts`.
- Content first, minimal JS. Prefer server components and static generation.
