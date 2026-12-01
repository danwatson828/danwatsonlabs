import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@dwl/ui/components/card";
import { CaseStudyLink } from "@dwl/ui/components/case-study-link";
import { projects } from "@/lib/projects";

export default function Home() {
  return (
    <div className="mx-auto max-w-4xl px-6 py-20">
      <header className="max-w-2xl">
        <p className="text-sm font-medium text-muted-foreground">Dan Watson</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">
          Product, AI, and analytics for health and sports.
        </h1>
        <p className="mt-4 text-lg text-muted-foreground">
          Working demos built end to end: the data pipeline, the rules, the AI layer, and the
          interface. Each one comes with a write-up of how it was built.
        </p>
      </header>

      <section className="mt-14 grid gap-6 sm:grid-cols-2">
        {projects.map((p) => (
          <Card key={p.slug} className="flex flex-col">
            <CardHeader>
              <CardTitle>
                <a href={p.href} className="hover:underline underline-offset-4">
                  {p.name}
                </a>
              </CardTitle>
              <CardDescription>{p.summary}</CardDescription>
            </CardHeader>
            <CardContent className="mt-auto flex items-center justify-between gap-4">
              <ul className="flex flex-wrap gap-1.5">
                {p.tags.map((t) => (
                  <li key={t} className="rounded-full bg-muted px-2 py-0.5 text-xs">
                    {t}
                  </li>
                ))}
              </ul>
              <CaseStudyLink slug={p.slug} className="shrink-0" />
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
