import { PAGES, pageMetadata } from "@/components/page/pages";
import { ClassClient } from "./ClassClient";

export const metadata = pageMetadata(PAGES.studyClass);

export default function Page() {
  return <ClassClient />;
}
