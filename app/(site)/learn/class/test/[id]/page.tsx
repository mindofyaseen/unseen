import { PAGES, pageMetadata } from "@/components/page/pages";
import { TestClient } from "./TestClient";

export const metadata = pageMetadata(PAGES.test);

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <TestClient id={(await params).id} />;
}
