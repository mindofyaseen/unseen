import type { Metadata } from "next";
import { Studio } from "@/features/v2/studio/Studio";

export const metadata: Metadata = {
  title: "Cloud studio",
  description: "Build a small cloud app by ear and keyboard, find the missing part and learn with an AI coach. A teaching model, never a real AWS account.",
};

export default function Page() {
  return <Studio />;
}
