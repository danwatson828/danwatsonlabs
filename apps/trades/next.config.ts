import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dwl/ui", "@dwl/cba-rules", "@dwl/player-model"],
};

export default nextConfig;
