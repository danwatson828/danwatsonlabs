import * as React from "react";
import { ImageSlot } from "./image-slot";
import { LinkRow, type RowLink } from "./link-row";

export type ProjectCardProps = {
  title: string;
  description: string;
  screenshotCaption: string[];
  /** Real screenshot. Replaces the placeholder. */
  screenshot?: React.ReactNode;
  links: RowLink[];
  headingLevel?: "h2" | "h3";
};

export function ProjectCard({
  title,
  description,
  screenshotCaption,
  screenshot,
  links,
  headingLevel: Heading = "h3",
}: ProjectCardProps) {
  return (
    <article className="flex h-full flex-col gap-4">
      <ImageSlot caption={screenshotCaption} className="h-60 rounded-card">
        {screenshot}
      </ImageSlot>
      <Heading className="font-serif text-card-title text-ink">{title}</Heading>
      <p className="text-blurb text-muted-foreground">{description}</p>
      <LinkRow links={links} className="mt-auto" />
    </article>
  );
}
