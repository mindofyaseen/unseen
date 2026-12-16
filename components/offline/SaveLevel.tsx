"use client";

import { useEffect, useState } from "react";
import { OFFLINE_CACHE, askWorker, countSaved, estimateBytes, levelPaths, spokenBytes } from "./levelOffline";

/**
 * "Save this level for offline" (F26, ADR-064). Says the lesson count and an estimated size before
 * saving, progress while saving, and the real size after. Status goes to one polite region.
 */
export default function SaveLevel({ levelTitle, topicIds }: { levelTitle: string; topicIds: string[] }) {
  const paths = levelPaths(topicIds);
  const [saved, setSaved] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const key = paths.join(",");

  useEffect(() => {
    let live = true;
    if (typeof caches === "undefined" || !("serviceWorker" in navigator)) return;
    void caches
      .open(OFFLINE_CACHE)
      .then((c) => countSaved(c, key.split(",")))
      .then((n) => live && setSaved(n));
    return () => {
      live = false;
    };
  }, [key]);

  if (saved === null) return null;
  const lessons = topicIds.length;
  const all = saved >= paths.length;

  function save() {
    setBusy(true);
    setStatus(`Saving ${levelTitle} for offline.`);
    const ok = askWorker("save-pages", paths, (r) => {
      if (r.type === "progress") setStatus(`Saved ${Math.max(0, r.saved - 1)} of ${lessons} lessons.`);
      if (r.type === "done") {
        setBusy(false);
        setSaved(r.saved);
        setStatus(
          r.saved >= paths.length
            ? `${levelTitle} is saved for offline: ${lessons} lessons, ${spokenBytes(r.bytes)}. They open with no connection.`
            : `Only ${Math.max(0, r.saved - 1)} of ${lessons} lessons were saved. Check the connection and try again.`,
        );
      }
    });
    if (!ok) {
      setBusy(false);
      setStatus("Offline saving is getting ready. Reload the page once, then try again.");
    }
  }

  function remove() {
    setBusy(true);
    const ok = askWorker("remove-pages", paths, () => {
      setBusy(false);
      setSaved(1);
      setStatus(`The offline copy of ${levelTitle} is removed.`);
    });
    if (!ok) setBusy(false);
  }

  return (
    <div className="pv-actions learn-offline">
      {all ? (
        <button type="button" className="pv-btn" onClick={remove} disabled={busy}>
          Remove the offline copy of {levelTitle}
        </button>
      ) : (
        <button type="button" className="pv-btn" onClick={save} disabled={busy}>
          {busy ? "Saving for offline" : `Save ${levelTitle} for offline (${lessons} lessons, about ${spokenBytes(estimateBytes(lessons, saved > 0))})`}
        </button>
      )}
      <p className="pv-caption" role="status">
        {status}
      </p>
    </div>
  );
}
