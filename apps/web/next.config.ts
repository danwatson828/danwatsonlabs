import createMDX from "@next/mdx";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dwl/ui"],
  async redirects() {
    return [
      { source: "/builds/site", destination: "/projects", permanent: true },
      { source: "/builds/:slug", destination: "/projects/:slug", permanent: true },
    ];
  },
};

export default createMDX()(nextConfig);
