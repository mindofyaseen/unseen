import { PAGES, pageMetadata } from "@/components/page/pages";
import { ImpactClient } from "./ImpactClient";

export const metadata = pageMetadata(PAGES.impact);

export default function Page() {
  return <ImpactClient />;
}
