import type { Metadata } from "next";
import Image from "next/image";
import { Button } from "@dwl/ui/components/button";
import { Stat } from "@dwl/ui/components/stat";
import { about, type CardItem } from "@/content/about";
import AboutCopy from "@/content/about.mdx";

export const metadata: Metadata = { title: about.title, description: about.intro[0] };

/** Section headings sit one step below the page's H1 here, so they use the smaller size. */
const copyComponents = {
  h2: (props: React.ComponentProps<"h2">) => (
    <h2 className="mt-5 font-serif text-subheading font-medium text-ink first:mt-0" {...props} />
  ),
};

function CardList({ heading, items }: { heading: string; items: CardItem[] }) {
  return (
    <div className="border-t pt-6 first:border-t-0 first:pt-0">
      <h2 className="text-link font-semibold text-ink">{heading}</h2>
      <ul className="mt-4 flex flex-col gap-4">
        {items.map((item) => (
          <li key={`${item.title}-${item.where}`}>
            <p className="text-blurb font-semibold text-ink">{item.title}</p>
            <p className="text-footer">
              <span className="font-medium text-accent">{item.where}</span>
              {item.dates && <span className="whitespace-nowrap text-subtle"> · {item.dates}</span>}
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
        <p className="font-serif text-hello text-accent">{about.eyebrow}</p>
        <h1 className="mt-3 font-serif text-title text-balance text-ink">{about.headline}</h1>
        <div className="mt-5 flex max-w-[680px] flex-col gap-4 text-lead text-body">
          {about.intro.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </header>

      <section
        aria-labelledby="highlights-heading"
        className="mt-10 rounded-card bg-accent-soft p-6 md:mt-12 md:p-8"
      >
        <h2 id="highlights-heading" className="text-link font-semibold text-ink">
          {about.highlights.heading}
        </h2>
        <dl className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-10">
          {about.highlights.stats.map((s) => (
            <Stat key={s.value} {...s} />
          ))}
        </dl>
      </section>

      {/* Story first on phones; the experience card follows it, and sits to the right on wide screens. */}
      <div className="mt-10 grid gap-12 md:mt-14 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
        <div className="flex max-w-[680px] flex-col gap-5">
          <AboutCopy components={copyComponents} />
        </div>
        <aside
          aria-label="Experience and education"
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
          <CardList {...about.experience} />
          <CardList {...about.education} />
          <div className="flex flex-wrap gap-3 border-t pt-6">
            <Button asChild className="w-full">
              <a href={about.resume.href} target="_blank" rel="noopener noreferrer">
                {about.resume.label}
                <span className="sr-only"> ({about.resume.hint})</span>
                <span aria-hidden="true">{about.resume.arrow}</span>
              </a>
            </Button>
            {about.links.map((link) => (
              <Button key={link.href} asChild variant="secondary" className="flex-1">
                <a href={link.href}>
                  {link.label}
                  <span aria-hidden="true">{link.arrow}</span>
                </a>
              </Button>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
