import { PAGES, pageMetadata } from "@/components/page/pages";
import { PhotoClient } from "./PhotoClient";

export const metadata = pageMetadata(PAGES.photo);

export default function Page() {
  return <PhotoClient />;
}
