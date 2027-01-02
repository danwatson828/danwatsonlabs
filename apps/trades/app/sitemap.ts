import type { MetadataRoute } from "next";
import { NBA_TEAMS } from "@/lib/nba-teams";
import { ORIGIN } from "@/lib/origin";
import { PLAYER_ROWS } from "@/lib/players";
import { profileOf } from "@/lib/profiles";

const PAGES = [
  "/",
  "/teams",
  "/players",
  "/second-opinion",
  "/deadline",
  "/free-agents",
  "/payroll",
  "/trade",
  "/sign",
  "/resign",
  "/contract",
  "/waive",
  "/draft",
  "/rookies",
  "/calendar",
  "/lab",
  "/lab/bakeoff",
  "/glossary",
];
const TABS = ["", "/roster", "/cap", "/trade", "/summer", "/draft", "/calendar"];

export default function sitemap(): MetadataRoute.Sitemap {
  const teams = NBA_TEAMS.flatMap((t) => TABS.map((tab) => `/team/${t.code}${tab}`));
  // A few long-gone players have a projection but no profile, so no page.
  const players = PLAYER_ROWS.filter((r) => profileOf(r.id)).map((r) => `/player/${r.id}`);
  return [...PAGES, ...teams, ...players].map((path) => ({ url: `${ORIGIN}${path}` }));
}
