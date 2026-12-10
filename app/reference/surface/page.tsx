import type { Metadata } from "next";
import SurfaceClient from "./SurfaceClient";

export const metadata: Metadata = {
  title: "Surfaces | Unseen",
  description: "Hear a 3D surface z = f(x, y): walk it with the arrow keys, height is pitch.",
};

export default function Page() {
  return <SurfaceClient />;
}
