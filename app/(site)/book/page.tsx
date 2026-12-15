import type { Metadata } from "next";
import BookClient from "./BookClient";

export const metadata: Metadata = {
  title: "Textbook to audio book: Unseen",
  description: "Turn the pages of a textbook PDF into an accessible audio book: every page read in order, equations in words, diagrams described and ready to explore by sound.",
};

export default function BookPage() {
  return <BookClient />;
}
