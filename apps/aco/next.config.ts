import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dwl/ui", "@dwl/mssp-rules"],
  // History moved into the tips on each number.
  redirects: async () => [
    { source: "/aco/:id/:year/history", destination: "/aco/:id/:year", permanent: true },
  ],
};

export default nextConfig;
