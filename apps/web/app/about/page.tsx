import type { Metadata } from "next";
import Image from "next/image";
import { Button } from "@dwl/ui/components/button";
import { LinkRow } from "@dwl/ui/components/link-row";
import { Stat } from "@dwl/ui/components/stat";
import { about } from "@/content/about";
import AboutCopy from "@/content/about.mdx";

export const metadata: Metadata = { title: about.title, description: about.headline };

/** Section headings sit one step below the page's H1 here, so they use the smaller size. */
const copyComponents = {
  h2: (props: React.ComponentProps<"h2">) => (
    <h2 className="mt-5 font-serif text-subheading font-medium text-ink first:mt-0" {...props} />
  ),
};

export default function About() {
  return (
    <div className="page-container pt-4 pb-20 md:pt-10 md:pb-24">
      <header className="max-w-[860px]">
        <h1 className="font-serif text-title text-balance text-ink">{about.headline}</h1>
        <p className="mt-5 max-w-[680px] text-lead text-body">{about.lede}</p>
      </header>

      <div className="mt-10 grid gap-12 md:mt-14 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
        <aside
          aria-label="At a glance"
          className="flex flex-col gap-7 self-start rounded-card border p-6 md:p-8 lg:sticky lg:top-8 lg:order-2"
        >
          {about.photo && (
            <Image
              src={about.photo.src}
              alt={about.photo.alt}
              width={680}
              height={850}
              className="aspect-[4/5] w-full rounded-photo object-cover"
            />
          )}
          <dl className="flex flex-col gap-6">
            {about.stats.map((s) => (
              <Stat key={s.value} {...s} />
            ))}
          </dl>
          <div className="border-t pt-6">
            <h2 className="text-link font-semibold text-ink">{about.education.heading}</h2>
            <ul className="mt-3 flex flex-col gap-1.5 text-blurb text-body">
              {about.education.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-5 border-t pt-6">
            <div className="flex flex-wrap gap-3">
              <Button asChild>
                <a href={about.email.href}>{about.email.label}</a>
              </Button>
              <Button asChild variant="secondary">
                <a href={about.linkedin.href}>
                  {about.linkedin.label}
                  <span aria-hidden="true">{about.linkedin.arrow}</span>
                </a>
              </Button>
            </div>
            <LinkRow links={[about.resume]} />
          </div>
        </aside>

        <div className="flex max-w-[680px] flex-col gap-5 lg:order-1">
          <AboutCopy components={copyComponents} />
        </div>
      </div>
    </div>
  );
}
