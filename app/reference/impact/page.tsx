import type { Metadata } from "next";
import ImpactClient from "./ImpactClient";

export const metadata: Metadata = { title: "Impact | Unseen", description: "Live totals: diagrams made accessible, students learning by sound, teachers and classrooms." };

export default function Page() {
  return <ImpactClient />;
}
