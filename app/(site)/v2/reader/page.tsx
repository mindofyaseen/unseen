import type { Metadata } from "next";
import { ReaderClient } from "@/features/v2/reader/ReaderClient";

export const metadata: Metadata = { title: "Document reader", description: "Hear a PDF, a page photo or a WhatsApp chat sentence by sentence, and explore its diagrams with the Conductor." };

export default function Page() {
  return <ReaderClient />;
}
