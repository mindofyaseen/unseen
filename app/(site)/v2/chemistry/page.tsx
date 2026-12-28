import type { Metadata } from "next";
import { ChemistryLab } from "@/features/v2/chemistry/ChemistryLab";

export const metadata: Metadata = { title: "Chemistry lab", description: "Walk molecules atom by atom by ear, build your own and print them for touch." };

export default function Page() {
  return <ChemistryLab />;
}
