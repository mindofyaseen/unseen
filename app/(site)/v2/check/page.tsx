import type { Metadata } from "next";
import { CheckPage } from "@/features/v2/share/CheckPage";

export const metadata: Metadata = { title: "Check a shared diagram", description: "See the layers, key points and checks of a diagram a student shared." };

export default function Page() {
  return <CheckPage />;
}
