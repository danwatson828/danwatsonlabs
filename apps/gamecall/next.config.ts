import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dwl/ui", "@dwl/gamecall-engine"],
  // Unlisted until launch. There is no robots.txt on purpose: a crawler has to be able to read
  // the page to see that it mustn't be indexed. The header covers the data files too.
  headers: async () => [
    { source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
  ],
};

export default nextConfig;
