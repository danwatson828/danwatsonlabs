import type { Metadata } from "next";
import { Button } from "@dwl/ui/components/button";
import { resume } from "@/content/resume";

export const metadata: Metadata = { title: resume.title, description: resume.summary };

export default function Resume() {
  return (
    <div className="page-container flex flex-col gap-10 pt-8 pb-16">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-serif text-title text-ink">{resume.title}</h1>
          <Button asChild>
            <a href={resume.download.href} download>
              {resume.download.label}
            </a>
          </Button>
        </div>
        <p className="max-w-[720px] text-lead text-body">{resume.summary}</p>
      </div>
      {resume.sections.map((section) => (
        <section key={section.heading} className="max-w-[720px] border-t pt-7">
          <h2 className="font-serif text-heading font-medium text-ink">{section.heading}</h2>
          <ul className="mt-5 flex flex-col gap-7">
            {section.items.map((item) => (
              <li key={`${item.title}-${item.where ?? ""}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <h3 className="text-prose font-semibold text-ink">{item.title}</h3>
                  {item.dates && <p className="text-blurb text-subtle">{item.dates}</p>}
                </div>
                {item.where && <p className="text-blurb text-body">{item.where}</p>}
                {item.points && (
                  <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-blurb text-body">
                    {item.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
