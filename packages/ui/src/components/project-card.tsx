import * as React from "react";
import { ImageSlot } from "./image-slot";
import { LinkRow, type RowLink } from "./link-row";

export type ProjectCardProps = {
  title: string;
  /** One string per paragraph. */
  description: string[];
  /** Short context line above the title, e.g. "Health tech · CMS public data". */
  eyebrow?: string;
  screenshotCaption: string[];
  /** Real screenshot. Replaces the placeholder. */
  screenshot?: React.ReactNode;
  /**
   * Where a click on the screenshot goes, usually the live app. A mouse shortcut only:
   * the link row carries the same link for keyboard and screen-reader users.
   */
  screenshotHref?: string;
  links: RowLink[];
  headingLevel?: "h2" | "h3";
};

const frame = "aspect-[5/3] rounded-card border border-border bg-muted";

export function ProjectCard({
  title,
  description,
  eyebrow,
  screenshotCaption,
  screenshot,
  screenshotHref,
  links,
  headingLevel: Heading = "h3",
}: ProjectCardProps) {
  const slot = (
    <ImageSlot caption={screenshotCaption} className={frame}>
      {screenshot}
    </ImageSlot>
  );
  return (
    <article className="flex h-full flex-col">
      {screenshot && screenshotHref ? (
        <a
          href={screenshotHref}
          tabIndex={-1}
          aria-hidden="true"
          className="block rounded-card transition-opacity hover:opacity-90"
        >
          {slot}
        </a>
      ) : (
        slot
      )}
      {eyebrow && <p className="mt-6 text-footer font-medium text-subtle">{eyebrow}</p>}
      <Heading className={`${eyebrow ? "mt-2" : "mt-6"} font-serif text-card-title text-ink`}>
        {title}
      </Heading>
      <div className="mt-3 flex flex-col gap-3 text-blurb text-muted-foreground">
        {description.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
      <LinkRow links={links} className="mt-auto pt-5" />
    </article>
  );
}
