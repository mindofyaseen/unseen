import type { Metadata } from "next";
import { DemoPath } from "@/features/demo/DemoPath";

export const metadata: Metadata = {
  title: "Three minute demo",
  description: "A guided path for judges in six short stops: Lights Out, a document by ear, checked math, a cloud plan you can hear, an outage drill and what is real today.",
};

export default function Page() {
  return <DemoPath />;
}
