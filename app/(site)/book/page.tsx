import { PAGES, pageMetadata } from "@/components/page/pages";
import { BookClient } from "./BookClient";

export const metadata = pageMetadata(PAGES.book);

export default function Page() {
  return <BookClient />;
}
