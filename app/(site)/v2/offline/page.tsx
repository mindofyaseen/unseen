import type { Metadata } from "next";
import { LevelTours } from "@/features/v2/offline/LevelTours";

export const metadata: Metadata = { title: "Offline tours of a level", description: "Save the spoken tour of every lesson in a level in one step." };

export default function Page() {
  return <LevelTours />;
}
