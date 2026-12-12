import { site } from "@/content/site";

/**
 * The site mark: a W drawn as a line chart, ending on a high point, on a cobalt tile.
 * app/icon.svg is the same drawing.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" className="fill-accent" />
      <path
        d="M6.5 13 11 23.5 15.8 15 20.3 21 25 8.5"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="fill-none stroke-accent-foreground"
      />
      <circle cx="25" cy="8.5" r="3" className="fill-accent-foreground" />
    </svg>
  );
}

/** Logo and "Dan Watson Labs", for the top-left of the nav. */
export function Brand() {
  return (
    <span className="flex items-center gap-2.5 font-serif text-wordmark whitespace-nowrap">
      <Logo className="size-7 shrink-0 md:size-8" />
      <span>
        {site.brand.name} <span className="text-accent">{site.brand.suffix}</span>
      </span>
    </span>
  );
}
