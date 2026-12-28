import type { MetadataRoute } from "next";
import { TOPICS } from "@unseen/curriculum";
import { PAGES } from "@/components/page/pages";
import { siteUrl } from "./site";

/** Every page in the one list of names, and every lesson. Pages that need a code or an account are left out. */
const PRIVATE = new Set(["/teacher", "/learn/class", "/v2/check", "/v2/tlx"]);

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const pages = [...new Set(["/", ...Object.values(PAGES).map((p) => p.href)])].filter((href) => !PRIVATE.has(href));
  return [...pages.map((href) => ({ url: `${base}${href === "/" ? "" : href}` })), ...TOPICS.map((t) => ({ url: `${base}/learn/${t.id}` }))];
}
