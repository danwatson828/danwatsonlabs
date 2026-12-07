"use client";

import Link from "next/link";
import { useState } from "react";
import { logoUrl } from "@/lib/team-brand";

export interface HeroFact {
  label: string;
  value: string;
  sub?: string;
  title?: string;
}

/**
 * The top of a player page: his photo on his team's color, the team logo as a watermark, his bio
 * and the numbers a GM reads first. Photos come from the NBA's CDN, then ESPN's; with neither,
 * his initials.
 */
export function PlayerHero({
  name,
  team,
  teamName,
  color,
  photos,
  tagline,
  bio,
  lastSeason,
  nextSeason,
  latest,
  chip,
  status,
}: {
  name: string;
  team: string;
  teamName?: string;
  color: string;
  photos: string[];
  tagline: string;
  bio: HeroFact[];
  lastSeason: { label: string; facts: HeroFact[] };
  nextSeason: { label: string; facts: HeroFact[] };
  latest?: string;
  chip?: React.ReactNode;
  /** The latest injury report's status, e.g. "Out", with what and when he's due back. */
  status?: { label: string; detail?: string };
}) {
  const [photo, setPhoto] = useState(0);
  const logo = logoUrl(team);
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2);
  return (
    <header
      className="relative overflow-hidden border-b text-white"
      style={
        {
          "--team": color,
          background:
            "linear-gradient(100deg, color-mix(in oklab, var(--team) 70%, black) 0%, color-mix(in oklab, var(--team) 88%, black) 45%, color-mix(in oklab, var(--team) 60%, black) 100%)",
        } as React.CSSProperties
      }
    >
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logo}
          alt=""
          aria-hidden
          className="pointer-events-none absolute -right-10 -top-16 size-80 opacity-[0.12] md:right-64"
        />
      )}
      <div className="relative flex flex-col gap-3 px-3 pt-3 md:flex-row md:items-end md:gap-5 md:px-4">
        <div className="flex items-end gap-3 md:gap-4">
          <div className="relative h-24 w-32 shrink-0 md:h-36 md:w-48">
            {photo < photos.length ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photos[photo]}
                alt={name}
                onError={() => setPhoto((i) => i + 1)}
                className="absolute inset-x-0 bottom-0 h-full w-full object-contain object-bottom"
              />
            ) : (
              <span className="absolute inset-x-4 bottom-2 grid aspect-square place-items-center rounded-full bg-white/15 text-3xl font-semibold">
                {initials}
              </span>
            )}
          </div>
          <div className="min-w-0 pb-3">
            <p className="flex items-center gap-1.5 text-footer text-white/80">
              {logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="" className="size-4" />
              )}
              {teamName && team ? (
                <Link href={`/team/${team}`} className="hover:underline">
                  {teamName}
                </Link>
              ) : (
                "Free agent"
              )}
              <span aria-hidden>·</span>
              {tagline}
            </p>
            <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight md:text-[2.125rem]">
              {name}
            </h1>
            {status && (
              <p className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-black/35 px-2 py-0.5 text-footer">
                <span className="size-1.5 rounded-full bg-low" aria-hidden />
                <span className="font-semibold">{status.label}</span>
                {status.detail && <span className="text-white/85">{status.detail}</span>}
              </p>
            )}
            <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-footer">
              {bio.map((f) => (
                <div key={f.label} className="flex gap-1" title={f.title}>
                  <dt className="text-white/65">{f.label}</dt>
                  <dd className="font-semibold">{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <div className="flex flex-col gap-2 pb-3 md:ml-auto">
          <FactRow label={lastSeason.label} facts={lastSeason.facts} />
          <FactRow label={nextSeason.label} facts={nextSeason.facts} chip={chip} />
        </div>
      </div>
      {latest && (
        <p className="relative border-t border-white/15 bg-black/20 px-3 py-1 text-footer text-white/85 md:px-4">
          {latest}
        </p>
      )}
    </header>
  );
}

function FactRow({
  label,
  facts,
  chip,
}: {
  label: string;
  facts: HeroFact[];
  chip?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 md:flex-row md:items-stretch">
      <span className="flex items-center text-label font-semibold uppercase text-white/65 md:w-14">
        {label}
      </span>
      <div className="grid grid-cols-3 gap-1 md:flex md:flex-wrap">
        {facts.map((f) => (
          <div
            key={f.label}
            title={f.title}
            className={`rounded-sm bg-white/10 px-2 py-1 md:min-w-[4.5rem] ${f.title ? "cursor-help" : ""}`}
          >
            <p className="text-[0.625rem] font-semibold uppercase tracking-wide text-white/65">
              {f.label}
            </p>
            <p className="text-[1.0625rem] font-semibold leading-tight tabular-nums">{f.value}</p>
            {f.sub && <p className="text-[0.625rem] text-white/70">{f.sub}</p>}
          </div>
        ))}
        {chip && (
          <div className="rounded-sm bg-white/10 px-2 py-1">
            <p className="text-[0.625rem] font-semibold uppercase tracking-wide text-white/65">
              Window
            </p>
            <div className="pt-0.5 [&_.chip]:bg-panel">{chip}</div>
          </div>
        )}
      </div>
    </div>
  );
}
