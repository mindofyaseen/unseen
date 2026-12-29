import type { Metadata } from "next";
import { TourMaker } from "@/features/v2/tour-maker/TourMaker";

export const metadata: Metadata = { title: "Tour maker", description: "Make a spoken tour of a diagram with your own notes and share it as a link." };

export default function Page() {
  return <TourMaker />;
}
