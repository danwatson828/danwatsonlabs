import Link from "next/link";
import { Button } from "@dwl/ui/components/button";
import { LinkRow } from "@dwl/ui/components/link-row";
import { ProjectGrid } from "@/components/project-grid";
import { ProjectShowcase } from "@/components/project-showcase";
import { home } from "@/content/home";
import { projects } from "@/content/projects";

const featured = home.featured.flatMap((slug) => projects.filter((p) => p.slug === slug));

export default function Home() {
  return (
    <>
      <section className="page-container pt-4 pb-16 md:pt-12 md:pb-20">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.07fr)_minmax(0,1fr)] lg:items-center lg:gap-16">
          <div>
            <p className="font-serif text-hello text-accent">{home.hello}</p>
            <h1 className="mt-4 font-serif text-display text-balance text-ink">
              {home.headline.lead}
              <em className="text-accent">{home.headline.emphasis}</em>
            </h1>
            <div className="mt-6 flex flex-col gap-4 text-lead text-body">
              {home.intro.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
            <div className="mt-8 flex flex-wrap gap-3.5">
              <Button asChild>
                <Link href={home.primaryCta.href}>{home.primaryCta.label}</Link>
              </Button>
              <Button asChild variant="secondary">
                <a href={home.secondaryCta.href} target="_blank" rel="noopener noreferrer">
                  {home.secondaryCta.label}
                  <span className="sr-only"> ({home.secondaryCta.hint})</span>
                  <span aria-hidden="true">{home.secondaryCta.arrow}</span>
                </a>
              </Button>
            </div>
          </div>
          <ProjectShowcase projects={featured} label={home.showcaseLabel} />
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
    </>
  );
}
