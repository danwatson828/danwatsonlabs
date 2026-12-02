import Link from "next/link";
import { Button } from "@dwl/ui/components/button";
import { LinkRow } from "@dwl/ui/components/link-row";
import { ProjectGrid } from "@/components/project-grid";
import { home } from "@/content/home";
import { projects } from "@/content/projects";

const featured = home.featured.flatMap((slug) => projects.filter((p) => p.slug === slug));

export default function Home() {
  return (
    <>
      <section className="page-container flex flex-col gap-6.5 pt-10 pb-14">
        <p className="font-serif text-hello text-accent">{home.hello}</p>
        <h1 className="max-w-[980px] font-serif text-display text-ink">
          {home.headline.lead}
          <em className="text-accent">{home.headline.emphasis}</em>
        </h1>
        <p className="max-w-[660px] text-lead text-muted-foreground">{home.intro}</p>
        <div className="flex flex-wrap gap-3.5">
          <Button asChild>
            <Link href={home.primaryCta.href}>{home.primaryCta.label}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href={home.secondaryCta.href}>{home.secondaryCta.label}</Link>
          </Button>
        </div>
      </section>
      <section className="page-container pb-16">
        <h2 className="mb-7 font-serif text-heading font-medium text-ink">{home.workHeading}</h2>
        <ProjectGrid projects={featured} headingLevel="h3" />
        <LinkRow links={[home.allProjects]} className="mt-8" />
      </section>
    </>
  );
}
