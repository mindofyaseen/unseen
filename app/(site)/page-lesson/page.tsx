import { PAGES, pageMetadata } from "@/components/page/pages";
import { PageLessonClient } from "./PageLessonClient";

export const metadata = pageMetadata(PAGES.pageLesson);

export default function Page() {
  return <PageLessonClient />;
}
