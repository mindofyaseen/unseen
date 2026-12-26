import { PAGES, pageMetadata } from "@/components/page/pages";
import { ChallengeClient } from "./ChallengeClient";

export const metadata = pageMetadata(PAGES.challenge);

export default function Page() {
  return <ChallengeClient />;
}
