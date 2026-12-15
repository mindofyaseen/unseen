"use client";

import { useEffect, useState } from "react";

/**
 * Registers the offline worker (ADR-038) and says, once, when the connection drops or returns.
 * Uses the browser's own status message region; no focus change.
 */
export default function OfflineSupport() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const off = () => setMessage("You are offline. Diagrams, equations, lessons, the challenge and tours you saved for offline still work. Photos, the tutor and live classes need the internet.");
    const on = () => setMessage("You are back online.");
    if (!navigator.onLine) off();
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, []);
  return (
    <div role="status" aria-live="polite" className={message.startsWith("You are offline") ? "offline-banner" : "sr-only"}>
      {message}
    </div>
  );
}
