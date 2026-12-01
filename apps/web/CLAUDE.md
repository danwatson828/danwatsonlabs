# apps/web: danwatsonlabs.com

Personal site and home for the "How this was built" case studies (`/builds/[slug]`).

- Deployed on Vercel at the root domain. Dev: `pnpm --filter @dwl/web dev` (port 3000).
- Project cards live in `lib/projects.ts`. Add a project there and a slug in `app/builds/[slug]`.
- Every app's footer links to `/builds/<slug>` here, so don't rename or remove slugs without redirects.
- Content first, minimal JS. Prefer server components and static generation.
