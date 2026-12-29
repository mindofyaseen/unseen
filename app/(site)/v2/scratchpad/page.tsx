import type { Metadata } from "next";
import { Scratchpad } from "@/features/v2/scratchpad/Scratchpad";

export const metadata: Metadata = { title: "Math scratchpad", description: "Write math working step by step, hear any step again on one key and check that each step follows." };

export default function Page() {
  return <Scratchpad />;
}
