"use client";

import { useMemo, useSyncExternalStore } from "react";
import { decodeDocFromUrl, type TactileDoc } from "@unseen/tactile-schema";
import { withCheck } from "./checks";

const subscribe = (listener: () => void) => {
  addEventListener("hashchange", listener);
  return () => removeEventListener("hashchange", listener);
};

/**
 * A diagram that travels in the link itself, after `#doc=` (ADR-035): browsers never send that part to
 * a server. Null when the link carries none, undefined while the server renders and cannot know, and a
 * reason when it cannot be read. Anyone can write such a link, so whatever it claims, no teacher here
 * has checked it.
 */
export function useSharedDoc():
  { doc: TactileDoc; hash: string } | { error: string } | null | undefined {
  const hash = useSyncExternalStore<string | null>(
    subscribe,
    () => location.hash,
    () => null,
  );
  return useMemo(() => {
    if (hash === null) return undefined;
    const text = new URLSearchParams(hash.slice(1)).get("doc");
    if (!text) return null;
    const read = decodeDocFromUrl(text);
    return read.ok
      ? { doc: withCheck(read.doc, "draft"), hash }
      : {
          error: "The diagram in this link is damaged, so it cannot be shown.",
        };
  }, [hash]);
}
