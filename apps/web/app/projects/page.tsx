import type { Metadata } from "next";
import { ProjectGrid } from "@/components/project-grid";
import { projects, projectsPage } from "@/content/projects";

export const metadata: Metadata = { title: projectsPage.title };

export default function Projects() {
  return (
    <section className="page-container pt-8 pb-16">
      <h1 className="mb-10 font-serif text-title text-ink">{projectsPage.title}</h1>
      <ProjectGrid projects={projects} headingLevel="h2" />
    </section>
  );
}
