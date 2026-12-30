import type { Metadata } from "next";

export const ORIGIN = "https://gamecall.danwatsonlabs.com";

export const cardImage = (query = "", alt = "Gamecall") => ({
  url: `/og${query && `?${query}`}`,
  width: 1200,
  height: 630,
  alt,
});

/** A page's title and description, for its tab and for the card a link to it unfolds into. */
export function preview(title: string, description: string, card = ""): Metadata {
  return {
    title: `${title} · Gamecall`,
    description,
    openGraph: {
      title,
      description,
      siteName: "Gamecall",
      type: "website",
      images: [cardImage(card, `${title.replace(/\.$/, "")}. ${description}`)],
    },
    twitter: { card: "summary_large_image", title, description },
  };
}
