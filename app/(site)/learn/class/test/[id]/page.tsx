import type { Metadata } from "next";
import TestClient from "./TestClient";

export const metadata: Metadata = {
  title: "Test: Unseen",
  description: "An accessible timed test with extra time, worked by keyboard and sound.",
  robots: { index: false },
};

export default async function TestPage({ params }: { params: Promise<{ id: string }> }) {
  return <TestClient id={(await params).id} />;
}
