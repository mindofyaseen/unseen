"use client";

import { useCallback, useEffect, useState } from "react";
import { PRESET_CATEGORIES, presets } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { backend } from "@/lib/backend";

export interface DiagramRow {
  id: string;
  title: string;
  subject: string;
  status: "draft" | "published";
  verification: "draft" | "ai_verified" | "teacher_verified";
  doc: TactileDoc;
}

/** Said when the library changes, so every section that lists it reloads. */
export const LIBRARY_EVENT = "unseen:library";
export const PRESETS = presets();
export { PRESET_CATEGORIES };

/** The signed-in teacher's own diagrams (Data API, row level security), newest first. */
export function useMyDiagrams() {
  const [rows, setRows] = useState<DiagramRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      const c = backend();
      const { data: s } = await c.auth.getSession();
      const uid = s.session?.user.id;
      if (!uid) return;
      const { data, error } = await c
        .from("diagrams")
        .select("id, title, subject, status, verification, doc")
        .eq("owner_id", uid)
        .order("created_at", { ascending: false });
      setFailed(Boolean(error));
      if (!error) setRows((data as DiagramRow[] | null) ?? []);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => live && void reload());
    const h = () => void reload();
    addEventListener(LIBRARY_EVENT, h);
    return () => {
      live = false;
      removeEventListener(LIBRARY_EVENT, h);
    };
  }, [reload]);
  return { rows, failed, reload };
}

/** A picker value: "preset:<id>" or "lib:<id>". */
export function docOf(
  key: string,
  library: readonly DiagramRow[] | null,
): TactileDoc | undefined {
  if (key.startsWith("lib:"))
    return library?.find((r) => `lib:${r.id}` === key)?.doc;
  return PRESETS.find((p) => `preset:${p.doc.id}` === key)?.doc;
}
