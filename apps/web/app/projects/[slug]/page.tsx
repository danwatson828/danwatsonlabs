import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkRow, type RowLink } from "@dwl/ui/components/link-row";
import { projects, projectsPage, statusLabels } from "@/content/projects";

export const dynamicParams = false;

export function generateStaticParams() {
  return projects.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/projects/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const project = projects.find((p) => p.slug === slug);
  if (!project) return {};
  const title = project.title;
  const description = project.blurb.join(" ");
  const images = project.screenshot
    ? [{ url: project.screenshot.src, alt: project.screenshot.alt }]
    : undefined;
  return {
    title,
    description,
    openGraph: { title, description, type: "article", url: `/projects/${slug}`, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function ProjectPage({ params }: PageProps<"/projects/[slug]">) {
  const { slug } = await params;
  const project = projects.find((p) => p.slug === slug);
  if (!project) notFound();

  const { default: CaseStudy } = await import(`@/content/projects/${slug}.mdx`);
  const links: RowLink[] = [
    { label: projectsPage.githubLabel, href: project.githubUrl, arrow: "↗", icon: "github" },
  ];
  if (project.liveUrl) {
    links.unshift({ label: projectsPage.liveLabel, href: project.liveUrl, arrow: "↗" });
  }

  return (
    <article className="page-container pt-8 pb-16">
      <div className="flex max-w-[720px] flex-col gap-5">
        <p className="text-link font-semibold text-muted-foreground">
          {projectsPage.eyebrow} · {statusLabels[project.status]}
        </p>
        <h1 className="font-serif text-title text-ink">{project.title}</h1>
        <LinkRow links={links} />
        <CaseStudy />
        <LinkRow links={[projectsPage.backLink]} className="mt-6" />
      </div>
    </article>
  );
}
