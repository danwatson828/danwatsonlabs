import type { MetadataRoute } from "next";
import { coachIds } from "@/lib/coach-files";
import { ORIGIN } from "@/lib/preview";

const PAGES = ["/", "/coaches", "/games", "/model", "/dataset"];

export default function sitemap(): MetadataRoute.Sitemap {
  return [...PAGES, ...coachIds().map((id) => `/coaches/${id}`)].map((path) => ({
    url: `${ORIGIN}${path}`,
  }));
}
