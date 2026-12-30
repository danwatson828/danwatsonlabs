import Link from "next/link";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";

export function FooterLinks() {
  return (
    <div className="flex flex-wrap gap-x-6 *:inline-flex *:min-h-11 *:items-center">
      <CaseStudyLink slug="fourth-down" />
      <Link href="/dataset" className="underline-offset-4 hover:text-ink hover:underline">
        Download the data
      </Link>
    </div>
  );
}
