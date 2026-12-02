import type { Metadata } from "next";
import { Button } from "@dwl/ui/components/button";
import { resume } from "@/content/resume";

export const metadata: Metadata = { title: resume.title };

export default function Resume() {
  return (
    <div className="page-container flex flex-col gap-10 pt-8 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-title text-ink">{resume.title}</h1>
        <Button asChild>
          <a href={resume.download.href} download>
            {resume.download.label}
          </a>
        </Button>
      </div>
      {resume.sections.map((section) => (
        <section key={section.heading} className="max-w-[720px] border-t pt-7">
          <h2 className="font-serif text-heading font-medium text-ink">{section.heading}</h2>
          <ul className="mt-5 flex flex-col gap-5">
            {section.items.map((item) => (
              <li key={item.title}>
                <h3 className="text-prose font-semibold text-ink">{item.title}</h3>
                {item.detail && <p className="text-blurb text-body">{item.detail}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
