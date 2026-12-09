import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dwl/ui", "@dwl/gameto11-engine", "@dwl/player-model"],
};

export default nextConfig;
