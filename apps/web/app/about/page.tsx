import type { Metadata } from "next";
import Image from "next/image";
import { Button } from "@dwl/ui/components/button";
import { Stat } from "@dwl/ui/components/stat";
import { about, type CardItem } from "@/content/about";
import AboutCopy from "@/content/about.mdx";

export const metadata: Metadata = { title: about.title, description: about.headline };

/** Section headings sit one step below the page's H1 here, so they use the smaller size. */
const copyComponents = {
  h2: (props: React.ComponentProps<"h2">) => (
    <h2 className="mt-5 font-serif text-subheading font-medium text-ink first:mt-0" {...props} />
  ),
};

function CardList({ heading, items }: { heading: string; items: CardItem[] }) {
  return (
    <div className="border-t pt-6">
      <h2 className="text-link font-semibold text-ink">{heading}</h2>
      <ul className="mt-4 flex flex-col gap-4">
        {items.map((item) => (
          <li key={`${item.title}-${item.where}`}>
            <p className="text-blurb font-semibold text-ink">{item.title}</p>
            <p className="text-footer">
              <span className="font-medium text-accent">{item.where}</span>
              <span className="text-subtle"> · {item.dates}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function About() {
  return (
    <div className="page-container pt-4 pb-20 md:pt-10 md:pb-24">
      <header className="max-w-[860px]">
        <h1 className="font-serif text-title text-balance text-ink">{about.headline}</h1>
        <p className="mt-5 max-w-[680px] text-lead text-body">{about.lede}</p>
      </header>

      {/* Story first on phones; the at-a-glance card follows it, and sits to the right on wide screens. */}
      <div className="mt-10 grid gap-12 md:mt-14 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
        <div className="flex max-w-[680px] flex-col gap-5">
          <AboutCopy components={copyComponents} />
        </div>
        <aside
          aria-label="At a glance"
          className="flex flex-col gap-7 self-start rounded-card border p-6 md:p-8"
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
          <CardList {...about.experience} />
          <CardList {...about.education} />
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
            <a
              href={about.resume.href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-link font-semibold text-accent underline-offset-4 hover:underline"
            >
              {about.resume.label}
              <span className="sr-only"> ({about.resume.hint})</span>
              <span aria-hidden="true"> {about.resume.arrow}</span>
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
}
