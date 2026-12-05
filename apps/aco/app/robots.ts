import type { MetadataRoute } from "next";

// Each ACO page is rendered on first visit and stored in Vercel's ISR cache (1,883 ACO-years,
// six tabs each). Crawlers walking every tab after each deploy used up the ISR write quota, so
// they get the overview page only. People still reach every tab.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/aco/*/*/peers",
        "/aco/*/*/payment",
        "/aco/*/*/area",
        "/aco/*/*/quality",
        "/aco/*/*/opportunity",
      ],
    },
  };
}
