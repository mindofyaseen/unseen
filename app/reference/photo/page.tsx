import type { Metadata } from "next";
import PhotoClient from "./PhotoClient";

export const metadata: Metadata = {
  title: "Photo to Tactile (reference client) | Unseen",
  description: "Turn a photo of a graph or circuit into a diagram you can explore by sound.",
};

export default function Page() {
  return <PhotoClient />;
}
