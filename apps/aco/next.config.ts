import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dwl/ui", "@dwl/mssp-rules"],
};

export default nextConfig;
