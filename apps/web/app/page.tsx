import Link from "next/link";
import { Button } from "@dwl/ui/components/button";
import { LinkRow } from "@dwl/ui/components/link-row";
import { Stat } from "@dwl/ui/components/stat";
import { ContactLinks } from "@/components/contact-links";
import { ProjectGrid } from "@/components/project-grid";
import { ProjectShowcase } from "@/components/project-showcase";
import { home } from "@/content/home";
import { projects } from "@/content/projects";

const featured = home.featured.flatMap((slug) => projects.filter((p) => p.slug === slug));

/** The first paragraph sits beside the app screenshots; the others follow below, in one column. */
const [opening, ...rest] = home.intro;

export default function Home() {
  return (
    <>
      <section className="page-container pt-4 pb-16 md:pt-12 md:pb-20">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.07fr)_minmax(0,1fr)] lg:items-start lg:gap-16">
          <div>
            <p className="font-serif text-hello text-accent">{home.hello}</p>
            <h1 className="mt-4 font-serif text-display text-balance text-ink">
              {home.headline.lead}
              <em className="text-accent">{home.headline.emphasis}</em>
            </h1>
            <p className="mt-6 text-lead text-body">{opening}</p>
            <div className="mt-8 flex flex-wrap gap-3.5">
              <Button asChild>
                <Link href={home.primaryCta.href}>{home.primaryCta.label}</Link>
              </Button>
              <Button asChild variant="secondary">
                <a href={home.secondaryCta.href}>{home.secondaryCta.label}</a>
              </Button>
            </div>
          </div>
          <ProjectShowcase projects={featured} label={home.showcaseLabel} />
        </div>
        <div className="mt-12 grid gap-10 md:mt-16 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-20">
          <div className="flex flex-col gap-4 text-lead text-body">
            {rest.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          <aside
            aria-labelledby="results-heading"
            className="rounded-card bg-accent-soft p-6 md:p-8"
          >
            <h2 id="results-heading" className="text-link font-semibold text-ink">
              {home.results.heading}
            </h2>
            <dl className="mt-6 grid gap-6 sm:max-lg:grid-cols-3">
              {home.results.stats.map((s) => (
                <Stat key={s.value} {...s} />
              ))}
            </dl>
          </aside>
        </div>
      </section>

      <section
        id="work"
        aria-labelledby="work-heading"
        className="page-container scroll-mt-4 pb-20 md:pb-24"
      >
        <div className="mb-10 grid gap-3 border-t pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
          <h2 id="work-heading" className="font-serif text-heading font-medium text-ink">
            {home.work.heading}
          </h2>
          <p className="text-lead text-muted-foreground">{home.work.intro}</p>
        </div>
        <ProjectGrid projects={featured} headingLevel="h3" />
        {projects.length > featured.length && (
          <LinkRow links={[home.allProjects]} className="mt-12" />
        )}
      </section>

      <section aria-labelledby="approach-heading" className="page-container pb-20 md:pb-24">
        <div className="grid gap-3 border-t pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
          <h2
            id="approach-heading"
            className="font-serif text-heading font-medium text-balance text-ink"
          >
            {home.approach.heading}
          </h2>
          <p className="text-lead text-muted-foreground">{home.approach.intro}</p>
        </div>
        <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
          {home.approach.steps.map((step, i) => (
            <li key={step.title} className="border-t pt-5">
              <p aria-hidden="true" className="font-serif text-subheading text-accent">
                {i + 1}
              </p>
              <h3 className="mt-2 font-serif text-subheading font-medium text-ink">{step.title}</h3>
              <p className="mt-3 text-blurb text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-10 max-w-[680px] text-lead text-body">{home.approach.closing}</p>
      </section>

      <section aria-labelledby="contact-heading" className="page-container pb-20 md:pb-24">
        <div className="flex flex-col gap-6 rounded-card bg-accent-soft px-6 py-8 md:px-12 md:py-11 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
          <div className="max-w-[560px] lg:max-w-[470px]">
            <h2 id="contact-heading" className="font-serif text-heading font-medium text-ink">
              {home.contact.heading}
            </h2>
            <p className="mt-2 text-lead text-body">{home.contact.body}</p>
          </div>
          <ContactLinks />
        </div>
      </section>
    </>
  );
}
