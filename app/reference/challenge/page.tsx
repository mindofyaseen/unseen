import type { Metadata } from "next";
import ChallengeClient from "./ChallengeClient";

export const metadata: Metadata = {
  title: "Blindfold Challenge (reference client) | Unseen",
  description: "Find the vertex of a parabola by sound alone.",
};

export default function Page() {
  return <ChallengeClient />;
}
