import type { Metadata } from "next";
import { LightsOut } from "@/features/v2/lightsout/LightsOut";

export const metadata: Metadata = {
  title: "Lights Out",
  description: "Spend two minutes in a blind student's place: the screen goes dark and you solve a task by ear and keyboard.",
};

export default function Page() {
  return <LightsOut />;
}
