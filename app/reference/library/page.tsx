import type { Metadata } from "next";
import LibraryClient from "./LibraryClient";

export const metadata: Metadata = { title: "Open Tactile Library | Unseen", description: "Search teacher checked tactile diagrams and explore them by sound." };

export default function Page() {
  return <LibraryClient />;
}
