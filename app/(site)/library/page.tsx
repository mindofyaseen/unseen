import { Suspense } from "react";
import { PAGES, pageMetadata } from "@/components/page/pages";
import { LibraryClient } from "./LibraryClient";

export const metadata = pageMetadata(PAGES.library);

export default function Page() {
  return (
    <Suspense
      fallback={
        <main id="main" style={{ padding: "32px var(--page-margin)" }}>
          <h1>{PAGES.library.title}</h1>
        </main>
      }
    >
      <LibraryClient />
    </Suspense>
  );
}
