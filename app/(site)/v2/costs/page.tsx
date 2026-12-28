import type { Metadata } from "next";
import { CostsPage } from "@/features/v2/impact/CostsPage";

export const metadata: Metadata = { title: "What it costs", description: "What Unseen costs to run, what touch output costs, and what is not measured yet." };

export default function Page() {
  return <CostsPage />;
}
