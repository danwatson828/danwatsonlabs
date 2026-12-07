"use client";

import Link from "next/link";
import { logoUrl } from "@/lib/team-brand";

/** A team's logo at a small size, optionally with its code, linking to its workspace. */
export function TeamLogo({ code, size = 16 }: { code: string; size?: number }) {
  const src = logoUrl(code);
  if (!src) return null;
  return (
    // Logos are SVGs from the NBA's CDN; next/image adds nothing for a 16px vector.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className="inline-block shrink-0"
      style={{ width: size, height: size }}
    />
  );
}

export function TeamMark({
  code,
  link = true,
  size = 16,
}: {
  code: string;
  link?: boolean;
  size?: number;
}) {
  if (!code) return <span className="text-muted-foreground">FA</span>;
  const inner = (
    <span className="inline-flex items-center gap-1 font-semibold text-ink">
      <TeamLogo code={code} size={size} />
      {code}
    </span>
  );
  return link ? (
    <Link href={`/team/${code}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>
      {inner}
    </Link>
  ) : (
    inner
  );
}
