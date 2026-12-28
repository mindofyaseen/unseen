import type { MetadataRoute } from "next";
import { siteUrl } from "./site";

/** Every page may be found, except the API, a class or homework reached by its code and the teacher's own pages. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/teacher", "/learn/class"] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
