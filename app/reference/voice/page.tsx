import type { Metadata } from "next";
import VoiceClient from "./VoiceClient";

export const metadata: Metadata = { title: "Voice | Unseen", description: "Choose a natural narrator: language, voice, accent, speaking style and speed." };

export default function Page() {
  return <VoiceClient />;
}
