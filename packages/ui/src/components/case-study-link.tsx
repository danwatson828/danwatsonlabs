import { cn } from "../lib/utils";

export type CaseStudySlug = "aco" | "trades" | "gameto11" | "fourth-down";

// Override with NEXT_PUBLIC_SITE_URL (e.g. http://localhost:3000) for local dev.
export const SITE_ORIGIN = process.env.NEXT_PUBLIC_SITE_URL ?? "https://danwatsonlabs.com";

export function caseStudyHref(slug: CaseStudySlug): string {
  return `${SITE_ORIGIN}/projects/${slug}`;
}

/** Required in each demo app's footer (not the site's): links to the "How this was built" case study. */
export function CaseStudyLink({ slug, className }: { slug: CaseStudySlug; className?: string }) {
  return (
    <a
      href={caseStudyHref(slug)}
      className={cn(
        "text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline",
        className,
      )}
    >
      How this was built →
    </a>
  );
}
