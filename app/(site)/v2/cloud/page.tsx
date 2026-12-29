import type { Metadata } from "next";
import { CloudPlayground } from "@/features/v2/cloud/CloudPlayground";

export const metadata: Metadata = { title: "AWS Playground by Ear", description: "Learn how the cloud works by listening: stories, guided builds and a mentor, all by sound and keyboard." };

export default function Page() {
  return <CloudPlayground />;
}
