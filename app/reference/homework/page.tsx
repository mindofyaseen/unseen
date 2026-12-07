import type { Metadata } from "next";
import HomeworkClient from "./HomeworkClient";

export const metadata: Metadata = { title: "Homework | Unseen", description: "Open homework with a code and solve it by sound and keyboard." };

export default async function Page({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  return <HomeworkClient initialCode={typeof code === "string" ? code : ""} />;
}
