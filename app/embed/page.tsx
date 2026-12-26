import type { Metadata } from "next";
import { topicById } from "@unseen/curriculum";
import { presetById } from "@unseen/engine";
import { EmbedClient } from "./EmbedClient";

export const metadata: Metadata = {
  title: "Hear this diagram: Unseen",
  description:
    "A diagram you can hear: play the whole curve, then explore it with the arrow keys.",
  robots: { index: false },
};

/**
 * The embeddable player (ADR-035): any site may frame this page (next.config.ts). A built-in example
 * (`?preset=`) or a lesson's diagram (`?topic=`) is resolved here, on the server; a shared diagram
 * travels in the link's hash (`#doc=`) and is read in the browser. The player itself calls no API
 * and stores nothing.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; topic?: string }>;
}) {
  const q = await searchParams;
  const preset = q.preset ? presetById(q.preset) : undefined;
  const topic = !preset && q.topic ? topicById(q.topic) : undefined;
  const doc = preset?.doc ?? topic?.doc ?? null;
  const full = preset
    ? `/explore?preset=${encodeURIComponent(preset.doc.id)}`
    : topic
      ? `/learn/${topic.id}`
      : "/explore";
  return (
    <EmbedClient doc={doc} full={full} asked={Boolean(q.preset ?? q.topic)} />
  );
}
