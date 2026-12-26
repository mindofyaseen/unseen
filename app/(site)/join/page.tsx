import { PAGES, pageMetadata } from "@/components/page/pages";
import { JoinClient } from "./JoinClient";

export const metadata = pageMetadata(PAGES.join);

/** A teacher's link may carry the code (`/join?code=123456`): the field starts filled. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const code = (await searchParams).code;
  return <JoinClient initialCode={typeof code === "string" ? code : ""} />;
}
