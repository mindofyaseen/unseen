"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useOnline } from "./connection";
import { startWorker, useWorker } from "./worker";

/** Long enough for a screen reader to say it, short enough that nobody meets it later. */
const BACK_MS = 5000;

/**
 * The offline worker and the one site-wide notice (PAGES "Global", ADR-038). Going offline shows a row that
 * says what still works and links to Offline. Coming back is said once, quietly, and then leaves the page.
 * Offline says both itself. No focus change.
 */
export function OfflineSupport() {
  const online = useOnline();
  const ready = useWorker() === "ready";
  const elsewhere = usePathname() !== "/offline";
  const [was, setWas] = useState(online);
  const [back, setBack] = useState(false);
  if (online !== was) {
    setWas(online);
    setBack(was === false);
  }
  useEffect(() => void startWorker(), []);
  useEffect(() => {
    if (!back) return;
    const timer = setTimeout(() => setBack(false), BACK_MS);
    return () => clearTimeout(timer);
  }, [back]);

  const cut = elsewhere && online === false;
  return (
    <div className={cut ? "offline-notice" : "sr-only"} role="status">
      {cut &&
        (ready ? (
          <p>
            You are offline. Diagrams, equations, the challenge and anything
            saved for offline still work.{" "}
            <Link href="/offline">What works offline</Link>
          </p>
        ) : (
          <p>
            You are offline. Keep this page open: other pages need a connection.
          </p>
        ))}
      {elsewhere && online && back && <p>You are back online.</p>}
    </div>
  );
}
