import type { Metadata } from "next";
import { notFound } from "next/navigation";

const builds = {
  site: "danwatsonlabs.com",
  aco: "MSSP ACO Performance Explorer",
  trades: "NBA Trade Machine",
} as const;

type Slug = keyof typeof builds;

function isSlug(s: string): s is Slug {
  return s in builds;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(builds).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/builds/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: isSlug(slug) ? `How this was built: ${builds[slug]}` : "Not found" };
}

export default async function BuildPage({ params }: PageProps<"/builds/[slug]">) {
  const { slug } = await params;
  if (!isSlug(slug)) notFound();

  return (
    <article className="mx-auto max-w-2xl px-6 py-20">
      <p className="text-sm text-muted-foreground">How this was built</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">{builds[slug]}</h1>
      <p className="mt-6 text-muted-foreground">
        Case study coming soon: problem framing, PRD, architecture decisions, evals, and what I
        would do next.
      </p>
    </article>
  );
}
