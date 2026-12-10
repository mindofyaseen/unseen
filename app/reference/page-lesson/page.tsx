import type { Metadata } from "next";
import PageLessonClient from "./PageLessonClient";

export const metadata: Metadata = {
  title: "Page to lesson | Unseen",
  description: "Photograph a whole textbook page and hear it as one lesson: text, equations and diagrams in reading order, with a question at the end.",
};

export default function Page() {
  return <PageLessonClient />;
}
