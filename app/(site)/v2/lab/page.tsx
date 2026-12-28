import type { Metadata } from "next";
import { Suspense } from "react";
import { V2Lab } from "@/features/v2/lab/V2Lab";

export const metadata: Metadata = {
  title: "Layered lab: Unseen",
  description: "Hear a diagram in layers, ping it by sonar, sweep it as music and export it for touch.",
};

/** Unseen 2.0, a standalone route: it changes no existing page. */
export default function Page() {
  return (
    <Suspense fallback={<main id="main"><h1>Layered lab</h1><p>Loading the diagram.</p></main>}>
      <V2Lab />
    </Suspense>
  );
}
