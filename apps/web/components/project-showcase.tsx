import Image from "next/image";
import type { Project } from "@/content/projects";

/**
 * Home's hero art: the first project large, the rest as named thumbnails below it.
 * Each opens the live app.
 */
export function ProjectShowcase({ projects, label }: { projects: Project[]; label: string }) {
  const shown = projects.filter((p) => p.screenshot && p.liveUrl);
  return (
    <ul aria-label={label} className="grid grid-cols-3 gap-x-4 gap-y-5 lg:pt-3">
      {shown.map((p, i) => (
        <li key={p.slug} className={i === 0 ? "col-span-3" : undefined}>
          <a href={p.liveUrl} className="group block">
            <Image
              src={p.screenshot!.src}
              alt=""
              width={1500}
              height={900}
              sizes={
                i === 0 ? "(min-width: 1024px) 550px, 100vw" : "(min-width: 1024px) 180px, 33vw"
              }
              loading="eager"
              fetchPriority={i === 0 ? "high" : "auto"}
              className={`aspect-[5/3] w-full border object-cover object-top transition-opacity group-hover:opacity-90 ${
                i === 0 ? "rounded-card shadow-xl" : "rounded-md shadow-md"
              }`}
            />
            <span
              className={
                i === 0
                  ? "sr-only"
                  : "mt-2.5 block text-footer font-semibold text-ink underline-offset-4 group-hover:underline"
              }
            >
              {p.title}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
