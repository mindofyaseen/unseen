import type { MetadataRoute } from "next";

/** Lets a phone or a computer install Unseen like an app. The service worker (public/sw.js) keeps it working offline. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Unseen: hear graphs and diagrams",
    short_name: "Unseen",
    description: "Hear graphs, circuits, shapes and molecules by sound, touch and Braille. Free, with no special hardware.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#07080c",
    theme_color: "#07080c",
    lang: "en",
    categories: ["education"],
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any", purpose: "any" },
      { src: "/apple-icon.png", type: "image/png", sizes: "180x180" },
    ],
  };
}
