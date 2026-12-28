import type { Metadata } from "next";
import { TourPage } from "@/features/v2/tour/TourPage";

export const metadata: Metadata = { title: "Tour of Unseen 2.0", description: "Seven stops in five minutes: layers, sonar, the blindfold challenge, chemistry and touch exports." };

export default function Page() {
  return <TourPage />;
}
