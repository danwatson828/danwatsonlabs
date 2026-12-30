import Link from "next/link";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";

const PAGES = [
  ["/", "Make the call"],
  ["/coaches", "Coaches"],
  ["/teams", "Teams"],
  ["/league", "League"],
  ["/games", "Past games"],
  ["/games/calls", "Best and worst calls"],
  ["/model", "How good is this model?"],
  ["/dataset", "Download the data"],
] as const;

/** Every page, so nothing is more than one tap from anywhere. */
export function FooterLinks() {
  return (
    <>
      <nav aria-label="All pages">
        <ul className="grid grid-cols-2 gap-x-6 sm:flex sm:flex-wrap">
          {PAGES.map(([href, name]) => (
            <li key={href}>
              <Link
                href={href}
                prefetch={false}
                className="flex min-h-11 items-center underline-offset-4 hover:text-ink hover:underline"
              >
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex *:inline-flex *:min-h-11 *:items-center">
        <CaseStudyLink slug="fourth-down" />
      </div>
    </>
  );
}
