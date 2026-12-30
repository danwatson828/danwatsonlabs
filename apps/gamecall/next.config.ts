import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

/** Changes whenever the packed models do. Shared links carry it (lib/link.ts). */
const models = createHash("sha256");
for (const file of ["model.bin.gz", "draws.bin.gz"])
  models.update(readFileSync(join(process.cwd(), "../../data/nfl/gamecall", file)));

const MODELS = "../../data/nfl/gamecall/*.bin.gz";
const GAMES = "../../data/nfl/gamecall/games/*";
const COACHES = "../../data/nfl/gamecall/coaches/**/*";
const CALLS = "../../data/nfl/gamecall/calls/*";
const TRENDS = "../../data/nfl/gamecall/trends.json";
const THEME = "../../packages/ui/src/styles/theme-gamecall.css";

const nextConfig: NextConfig = {
  transpilePackages: ["@dwl/ui", "@dwl/gamecall-engine"],
  env: { MODELS_VERSION: models.digest("hex").slice(0, 6) },
  // Read from disk by the preview cards, so they have to be shipped with the functions (ADR-020).
  outputFileTracingIncludes: {
    "/call": [MODELS, GAMES],
    "/games": [GAMES],
    "/games/calls": [CALLS],
    "/og": [MODELS, GAMES, COACHES, CALLS, TRENDS, THEME],
  },
  // Unlisted until launch. There is no robots.txt on purpose: a crawler has to be able to read
  // the page to see that it mustn't be indexed. The header covers the data files too.
  headers: async () => [
    { source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
  ],
  // The first links to a past play pointed at the home page.
  redirects: async () => [
    {
      source: "/",
      has: [{ type: "query", key: "play" }],
      destination: "/call",
      permanent: false,
    },
  ],
};

export default nextConfig;
