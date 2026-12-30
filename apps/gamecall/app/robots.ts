import type { MetadataRoute } from "next";
import { ORIGIN } from "@/lib/preview";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${ORIGIN}/sitemap.xml` };
}
