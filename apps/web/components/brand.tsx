import { site } from "@/content/site";

/** The site mark: three rising bars on a cobalt tile. app/icon.svg is the same drawing. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" className="fill-accent" />
      <rect x="8" y="17" width="4" height="7" rx="1.5" className="fill-accent-foreground" />
      <rect x="14" y="12.5" width="4" height="11.5" rx="1.5" className="fill-accent-foreground" />
      <rect x="20" y="8" width="4" height="16" rx="1.5" className="fill-accent-foreground" />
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
