import { PAGES, pageMetadata } from "@/components/page/pages";
import { VoiceClient } from "./VoiceClient";

export const metadata = pageMetadata(PAGES.voice);

export default function Page() {
  return <VoiceClient />;
}
