import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

// One page for now. No lastModified: with cacheComponents a build-time `new Date()` would be a
// guess, and a wrong date is worse for crawlers than none.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: absoluteUrl("/"),
      changeFrequency: "monthly",
      priority: 1,
    },
  ];
}
