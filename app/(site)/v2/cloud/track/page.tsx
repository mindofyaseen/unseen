import type { Metadata } from "next";
import { TrackPage } from "@/features/v2/track/TrackPage";

export const metadata: Metadata = { title: "Cloud practice track", description: "Practice cloud basics by sound: spaced questions, a guess before each answer and progress by domain." };

export default function Page() {
  return <TrackPage />;
}
