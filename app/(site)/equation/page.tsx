import { PAGES, pageMetadata } from "@/components/page/pages";
import { EquationClient } from "./EquationClient";

export const metadata = pageMetadata(PAGES.equation);

export default function Page() {
  return <EquationClient />;
}
