import Link from "next/link";
import { Button } from "@dwl/ui/components/button";
import { Stat } from "@dwl/ui/components/stat";
import { ProjectGrid } from "@/components/project-grid";
import { about } from "@/content/about";
import { home } from "@/content/home";
import { projects } from "@/content/projects";

const featured = home.featured.flatMap((slug) => projects.filter((p) => p.slug === slug));

export default function Home() {
  return (
    <>
      <section className="page-container pt-4 pb-16 md:pt-12 md:pb-24">
        <p className="font-serif text-hello text-accent">{home.hello}</p>
        <h1 className="mt-4 max-w-[920px] font-serif text-display text-balance text-ink">
          {home.headline.lead}
          <em className="text-accent">{home.headline.emphasis}</em>
        </h1>
        <p className="mt-6 max-w-[640px] text-lead text-body">{home.intro}</p>
        <div className="mt-8 flex flex-wrap gap-3.5">
          <Button asChild>
            <a href={home.primaryCta.href}>{home.primaryCta.label}</a>
          </Button>
          <Button asChild variant="secondary">
            <Link href={home.secondaryCta.href}>{home.secondaryCta.label}</Link>
          </Button>
        </div>
        <dl className="mt-12 grid gap-x-10 gap-y-7 border-t pt-8 sm:grid-cols-3 md:mt-14">
          {about.stats.map((s) => (
            <Stat key={s.value} {...s} />
          ))}
        </dl>
      </section>

      <section
        id="work"
        aria-labelledby="work-heading"
        className="page-container scroll-mt-4 pb-20 md:pb-24"
      >
        <div className="mb-10 max-w-[680px]">
          <h2 id="work-heading" className="font-serif text-heading font-medium text-ink">
            {home.work.heading}
          </h2>
          <p className="mt-3 text-lead text-muted-foreground">{home.work.intro}</p>
        </div>
        <ProjectGrid projects={featured} headingLevel="h3" />
      </section>

      <section aria-labelledby="contact-heading" className="page-container pb-20 md:pb-24">
        <div className="flex flex-col gap-6 rounded-card bg-accent-soft px-6 py-8 md:flex-row md:items-center md:justify-between md:px-12 md:py-11">
          <div>
            <h2 id="contact-heading" className="font-serif text-heading font-medium text-ink">
              {home.contact.heading}
            </h2>
            <p className="mt-2 text-lead text-body">{home.contact.body}</p>
          </div>
          <div className="flex flex-wrap gap-3.5">
            <Button asChild>
              <a href={home.contact.email.href}>{home.contact.email.label}</a>
            </Button>
            <Button asChild variant="secondary">
              <a href={home.contact.linkedin.href}>
                {home.contact.linkedin.label}
                <span aria-hidden="true">{home.contact.linkedin.arrow}</span>
              </a>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
