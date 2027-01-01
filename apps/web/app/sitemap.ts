import type { MetadataRoute } from "next";
import { projects } from "@/content/projects";
import { siteUrl } from "@/content/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["/", "/about", "/projects", ...projects.map((p) => `/projects/${p.slug}`)];
  return pages.map((path) => ({ url: new URL(path, siteUrl).href }));
}
