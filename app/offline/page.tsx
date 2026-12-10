import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Offline | Unseen", description: "What works in Unseen without an internet connection." };

/** Shown by the offline worker (ADR-038) when a page was never saved on this device. */
export default function Page() {
  return (
    <main id="main">
      <h1>You are offline</h1>
      <p>This page needs the internet, or it was not saved on this device yet. These work without a connection:</p>
      <ul>
        <li>
          <Link href="/reference/explore">Explore STEM</Link>, with every curriculum lesson and practice question
        </li>
        <li>
          <Link href="/reference/equation">Equation</Link>: type an equation and hear it
        </li>
        <li>
          <Link href="/reference/surface">Surfaces</Link>
        </li>
        <li>
          <Link href="/reference/challenge">Blindfold Challenge</Link>
        </li>
        <li>
          <Link href="/reference/voice">Voice settings</Link>
        </li>
      </ul>
      <p>Photo to Tactile, the page lesson, the tutor, natural voices, live classes and homework need the internet.</p>
    </main>
  );
}
