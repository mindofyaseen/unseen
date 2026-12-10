import type { Metadata } from "next";
import EmbedClient from "./EmbedClient";

export const metadata: Metadata = {
  title: "Hear this diagram | Unseen",
  description: "A diagram you can hear: play the curve, then explore it with the arrow keys.",
  robots: { index: false },
};

/** The embeddable diagram player (ADR-035). Any site may frame this page; see next.config.ts. */
export default function Page() {
  return <EmbedClient />;
}
