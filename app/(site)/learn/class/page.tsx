import type { Metadata } from "next";
import ClassClient from "./ClassClient";

export const metadata: Metadata = {
  title: "My class: Unseen",
  description: "Join your teacher's study class with a code and your first name, see your topics and take accessible tests with extra time.",
};

export default function ClassPage() {
  return <ClassClient />;
}
