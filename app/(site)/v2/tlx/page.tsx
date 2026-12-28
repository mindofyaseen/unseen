import type { Metadata } from "next";
import { TlxRecorder } from "@/features/v2/study/TlxRecorder";

export const metadata: Metadata = { title: "Workload recorder", description: "Record NASA-TLX workload after a task, with no personal data." };

export default function Page() {
  return <TlxRecorder />;
}
