import type { Metadata } from "next";
import { KitBuilder } from "@/features/v2/kit/KitBuilder";

export const metadata: Metadata = { title: "Teacher kit", description: "One ZIP of touch files for a level and a subject." };

export default function Page() {
  return <KitBuilder />;
}
