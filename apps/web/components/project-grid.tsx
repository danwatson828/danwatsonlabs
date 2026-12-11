import Image from "next/image";
import { ProjectCard } from "@dwl/ui/components/project-card";
import { projectsPage, type Project } from "@/content/projects";

export function ProjectGrid({
  projects,
  headingLevel,
}: {
  projects: Project[];
  headingLevel: "h2" | "h3";
}) {
  return (
    <div
      className={`grid gap-x-10 gap-y-16 md:grid-cols-2 ${projects.length === 3 ? "lg:grid-cols-3" : ""}`}
    >
      {projects.map((p) => (
        <ProjectCard
          key={p.slug}
          title={p.title}
          description={p.blurb}
          eyebrow={p.tags.join(" · ")}
          headingLevel={headingLevel}
          screenshotCaption={p.screenshotCaption}
          screenshot={
            p.screenshot && (
              <Image
                src={p.screenshot.src}
                alt={p.screenshot.alt}
                width={1500}
                height={900}
                sizes="(min-width: 768px) 50vw, 100vw"
                className="size-full object-cover object-top"
              />
            )
          }
          screenshotHref={p.liveUrl}
          links={[
            ...(p.liveUrl
              ? [{ label: projectsPage.liveLabel, href: p.liveUrl, arrow: "↗", context: p.title }]
              : []),
            {
              label: projectsPage.caseStudyLabel,
              href: `/projects/${p.slug}`,
              arrow: "→",
              context: p.title,
            },
            {
              label: projectsPage.githubLabel,
              href: p.githubUrl,
              arrow: "↗",
              icon: "github",
              context: p.title,
            },
          ]}
        />
      ))}
    </div>
  );
}
