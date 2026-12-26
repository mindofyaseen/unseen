"use client";

import { PageError, type Failure } from "@/components/page/PageError";

/** Any page of the site: the menu bar stays. */
export default function SiteError(failure: Failure) {
  return <PageError {...failure} ways />;
}
