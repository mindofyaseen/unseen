import type { Metadata } from "next";
import { SyllabusPage } from "@/features/v2/syllabus/SyllabusPage";

export const metadata: Metadata = { title: "Syllabus", description: "Which class and subject each lesson belongs to on the Punjab, Federal and Sindh boards." };

export default function Page() {
  return <SyllabusPage />;
}
