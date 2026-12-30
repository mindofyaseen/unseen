import type { Metadata } from "next";
import { Desk } from "@/features/v2/desk/Desk";

export const metadata: Metadata = { title: "Homework desk", description: "Hear your homework, solve it step by step in a scratchpad beside it and send the working back as text." };

export default function Page() {
  return <Desk />;
}
