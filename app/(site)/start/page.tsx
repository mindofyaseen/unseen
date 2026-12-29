import type { Metadata } from "next";
import { FirstRun } from "@/features/start/FirstRun";

export const metadata: Metadata = {
  title: "Start here",
  description: "A guided first run in five short steps: how Unseen speaks, a headphone check, your first graph by sound and a cloud story.",
};

export default function Page() {
  return <FirstRun />;
}
