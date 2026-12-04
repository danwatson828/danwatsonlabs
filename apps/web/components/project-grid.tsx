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
    <div className="grid gap-x-7 gap-y-12 md:grid-cols-2">
      {projects.map((p) => (
        <ProjectCard
          key={p.slug}
          title={p.title}
          description={p.blurb}
          headingLevel={headingLevel}
          screenshotCaption={p.screenshotCaption}
          screenshot={
            p.screenshot && (
              <Image
                src={p.screenshot.src}
                alt={p.screenshot.alt}
                width={1132}
                height={480}
                className="size-full object-cover"
              />
            )
          }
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
