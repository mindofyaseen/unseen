import type { Metadata } from "next";
import JoinClient from "./JoinClient";

export const metadata: Metadata = {
  title: "Join a live class | Unseen",
  description: "Enter your teacher's 6 digit code and hear the lesson's diagram change live.",
};

export default function Page() {
  return <JoinClient />;
}
