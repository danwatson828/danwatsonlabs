import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@dwl/ui/components/button";
import { PhotoSlot } from "@dwl/ui/components/photo-slot";
import { Stat } from "@dwl/ui/components/stat";
import { about } from "@/content/about";
import AboutCopy from "@/content/about.mdx";

export const metadata: Metadata = { title: about.title, description: about.headline };

export default function About() {
  return (
    <>
      <section className="page-container flex flex-col gap-10 pt-8 pb-16 md:flex-row md:items-start lg:gap-14">
        <PhotoSlot caption={about.photoCaption} className="max-w-[360px] md:w-1/3 md:shrink-0" />
        <div className="flex max-w-[640px] flex-col gap-5.5">
          <h1 className="font-serif text-title text-ink">{about.headline}</h1>
          <AboutCopy />
          <div className="mt-1.5 flex flex-wrap gap-3.5">
            <Button asChild>
              <a href={about.primaryCta.href}>{about.primaryCta.label}</a>
            </Button>
            <Button asChild variant="secondary">
              <Link href={about.secondaryCta.href}>{about.secondaryCta.label}</Link>
            </Button>
          </div>
        </div>
      </section>
      <section className="page-container pb-16">
        <dl className="grid gap-x-6 gap-y-8 border-t pt-7 md:grid-cols-3">
          {about.stats.map((s) => (
            <Stat key={s.value} {...s} />
          ))}
        </dl>
      </section>
    </>
  );
}
