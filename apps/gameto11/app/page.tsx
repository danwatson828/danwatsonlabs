import type { Metadata } from "next";
import { headers } from "next/headers";
import { App } from "@/components/app";
import { sharedGame, shareTitle } from "@/lib/shared-game";

type Search = Promise<Record<string, string | string[] | undefined>>;

/** A shared game's link previews with its final score: the title and the /og card. */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Search;
}): Promise<Metadata> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams))
    if (v !== undefined) params.set(k, Array.isArray(v) ? v[0]! : v);
  if (!params.get("seed")) return {};
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3003";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = `${proto}://${host}`;
  const q = `?${params}`;
  const g = await sharedGame(q, origin);
  if (!g) return {};
  const title = shareTitle(g);
  const description = "Watch the replay, then pick any two players and play your own game to 11.";
  const image = { url: `${origin}/og${q}`, width: 1200, height: 630, alt: `${title}, game to 11` };
  return {
    title: `${title} · Game to 11`,
    description,
    openGraph: { title, description, url: `${origin}/${q}`, type: "website", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

export default function Page() {
  return <App />;
}
