import createMDX from "@next/mdx";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dwl/ui"],
  async redirects() {
    return [
      { source: "/builds/site", destination: "/projects", permanent: true },
      { source: "/builds/:slug", destination: "/projects/:slug", permanent: true },
      // The resume is one file, the PDF. Old links to the /resume page land on it.
      { source: "/resume", destination: "/dan-watson-resume.pdf", permanent: false },
    ];
  },
  async headers() {
    // Show the resume in the browser instead of downloading it, with a readable name if saved.
    return [
      {
        source: "/dan-watson-resume.pdf",
        headers: [
          { key: "Content-Disposition", value: 'inline; filename="Dan-Watson-Resume.pdf"' },
        ],
      },
    ];
  },
};

export default createMDX()(nextConfig);
