import { PAGES, pageMetadata } from "@/components/page/pages";
import { HomeworkClient } from "./HomeworkClient";

export const metadata = pageMetadata(PAGES.homework);

/** A teacher's link may carry the code (`/homework?code=ABC234`): the field starts filled. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const code = (await searchParams).code;
  return <HomeworkClient initialCode={typeof code === "string" ? code : ""} />;
}
