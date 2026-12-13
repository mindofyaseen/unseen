import type { Metadata } from "next";
import WorldClient from "./WorldClient";

export const metadata: Metadata = {
  title: "The tactile world: Unseen",
  description: "Hear a graph and see it lit on the 3D printable relief plate a blind student would touch.",
};

export default function WorldPage() {
  return <WorldClient />;
}
