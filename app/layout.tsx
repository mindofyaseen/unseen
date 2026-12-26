import type { Metadata, Viewport } from "next";
import {
  DM_Mono,
  Fraunces,
  IBM_Plex_Sans,
  Noto_Sans_Arabic,
  Noto_Sans_Devanagari,
} from "next/font/google";
import { FIRST_PAINT } from "@/components/stage/firstPaint";
import "./globals.css";

const display = Fraunces({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});
const sans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-plex",
  display: "swap",
});
// Urdu, Arabic and Hindi (Design Plan, "Scripts and scaling"): fetched only when those letters appear.
const arabic = Noto_Sans_Arabic({
  subsets: ["arabic"],
  variable: "--font-arabic",
  display: "swap",
  preload: false,
});
const devanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  variable: "--font-devanagari",
  display: "swap",
  preload: false,
});
const mono = DM_Mono({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Unseen: hear a graph, feel its shape",
  description:
    "Unseen is a website for blind students. It turns graphs and diagrams into sound, Braille and 3D prints, so they can learn with their class.",
};

export const viewport: Viewport = {
  colorScheme: "dark light",
  // The browser's own bar on a phone: night, until the learner chooses light (StageCanvas).
  themeColor: "#07080c",
};

/**
 * The document for every page: fonts and the shared styles only. The site's own chrome (header,
 * menu, stage, offline notice) lives in `app/(site)/layout.tsx`, so the embed player another site
 * frames carries none of it.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // The script in the head adds the learner's choices of light and motion and the page's world here.
      suppressHydrationWarning
      className={[display, sans, mono, arabic, devanagari]
        .map((f) => f.variable)
        .join(" ")}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: FIRST_PAINT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
