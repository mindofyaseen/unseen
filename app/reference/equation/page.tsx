import type { Metadata } from "next";
import EquationClient from "./EquationClient";

export const metadata: Metadata = {
  title: "Equation to Tactile | Unseen",
  description: "Type an equation and explore an exact, verified diagram by sound.",
};

export default function Page() {
  return <EquationClient />;
}
