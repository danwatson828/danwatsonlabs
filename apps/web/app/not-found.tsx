import type { Metadata } from "next";
import { LinkRow } from "@dwl/ui/components/link-row";
import { site } from "@/content/site";

const { title, body, cta } = site.notFound;

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="page-container flex flex-col items-start gap-5 pt-8 pb-16">
      <h1 className="font-serif text-title text-balance text-ink">{title}</h1>
      <p className="max-w-[680px] text-lead text-body">{body}</p>
      <LinkRow links={[{ ...cta, arrow: "→" }]} />
    </div>
  );
}
