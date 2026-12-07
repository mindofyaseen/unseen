import type { Metadata } from "next";
import ExploreClient from "./ExploreClient";

export const metadata: Metadata = {
  title: "Explore by sound (reference client) | Unseen",
  description: "Explore graphs and circuits with spatial audio, landmarks and live sliders.",
};

export default function Page() {
  return <ExploreClient />;
}
