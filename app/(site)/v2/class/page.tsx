import type { Metadata } from "next";
import { ClassTools } from "@/features/v2/classroom/ClassTools";

export const metadata: Metadata = { title: "Classroom tools", description: "A QR join code and a laser pointer for a live class." };

export default function Page() {
  return <ClassTools />;
}
