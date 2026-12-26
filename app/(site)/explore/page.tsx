import { Suspense } from "react";
import { PAGES, pageMetadata } from "@/components/page/pages";
import { ExploreClient } from "./ExploreClient";

export const metadata = pageMetadata(PAGES.explore);

/** The chooser reads the URL (?preset=, ?local=1, ?job=, ?diagram=), so the Lab renders in the browser. */
export default function Page() {
  return (
    <Suspense
      fallback={
        <main id="main" style={{ padding: "40px var(--page-margin)" }}>
          <h1>{PAGES.explore.title}</h1>
          <p>{PAGES.explore.purpose}</p>
        </main>
      }
    >
      <ExploreClient />
    </Suspense>
  );
}
