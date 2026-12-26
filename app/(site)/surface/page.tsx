import { PAGES, pageMetadata } from "@/components/page/pages";
import { SurfaceClient } from "./SurfaceClient";

export const metadata = pageMetadata(PAGES.surface);

export default function Page() {
  return <SurfaceClient />;
}
