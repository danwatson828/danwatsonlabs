import type { MetadataRoute } from "next";
import { coachIds } from "@/lib/coach-files";
import { ORIGIN } from "@/lib/preview";
import { trends } from "@/lib/trend-files";

const PAGES = [
  "/",
  "/sheet",
  "/sheet/goal-line",
  "/sheet/clock",
  "/coaches",
  "/teams",
  "/league",
  "/games",
  "/games/calls",
  "/model",
  "/dataset",
];

export default function sitemap(): MetadataRoute.Sitemap {
  const coaches = coachIds().map((id) => `/coaches/${id}`);
  const teams = trends().teams.map(({ team }) => `/teams/${team}`);
  return [...PAGES, ...coaches, ...teams].map((path) => ({ url: `${ORIGIN}${path}` }));
}
