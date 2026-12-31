import Image from "next/image";
import { LinkRow } from "@dwl/ui/components/link-row";
import { projectsPage, type Project } from "@/content/projects";

/**
 * Home's compact take on the projects: a small screenshot, one line and two links each, so all
 * four fit on one screen. Phones skip the screenshots, which the hero shows just above.
 * The full write-ups are on /projects.
 */
export function ProjectTiles({ projects }: { projects: Project[] }) {
  return (
    <ul className="grid gap-6 lg:grid-cols-2">
      {projects.map((p) => (
        <li key={p.slug} className="flex flex-col gap-5 rounded-card border p-5 sm:flex-row">
          {p.screenshot && (
            // A mouse shortcut only: the link row carries the same link for keyboard and screen readers.
            <a
              href={p.liveUrl ?? `/projects/${p.slug}`}
              tabIndex={-1}
              aria-hidden="true"
              className="hidden shrink-0 self-start transition-opacity hover:opacity-90 sm:block sm:w-[210px] lg:max-xl:w-[150px]"
            >
              <Image
                src={p.screenshot.src}
                alt=""
                width={1500}
                height={900}
                sizes="210px"
                className="aspect-[5/3] w-full rounded-md border object-cover object-top"
              />
            </a>
          )}
          <div className="flex flex-col">
            <h3 className="font-serif text-subheading font-medium text-ink">{p.title}</h3>
            <p className="mt-1.5 mb-4 text-link text-muted-foreground">{p.summary}</p>
            <LinkRow
              className="mt-auto flex-row flex-wrap gap-x-5 sm:gap-x-4"
              links={[
                ...(p.liveUrl
                  ? [
                      {
                        label: projectsPage.short.live,
                        href: p.liveUrl,
                        arrow: "↗",
                        context: p.title,
                      },
                    ]
                  : []),
                {
                  label: projectsPage.short.caseStudy,
                  href: `/projects/${p.slug}`,
                  arrow: "→",
                  context: p.title,
                },
              ]}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
