"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "./nav";
import VoiceControl from "./VoiceControl";
import "./preview.css";

/**
 * Temporary preview UI shell: top navigation, per-page guidance and footer.
 * It wraps pages but never changes how a feature behaves. Delete app/_preview and
 * app/reference/layout.tsx to remove it (see docs/API_HANDOFF.md, "Temporary preview UI").
 */
export default function PreviewShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const current = NAV.find((n) => n.href === path);
  const [open, setOpen] = useState(false);

  return (
    <div className="pv-root">
      <header className="pv-header">
        <div className="pv-bar">
          <Link href="/" className="pv-brand" aria-label="Unseen home">
            <span aria-hidden="true" className="pv-logo">◉</span> Unseen
          </Link>
          <VoiceControl />
          <button type="button" className="pv-menu" aria-expanded={open} aria-controls="pv-nav" onClick={() => setOpen(!open)}>
            Menu
          </button>
          <nav id="pv-nav" aria-label="Main" className={open ? "pv-nav pv-nav-open" : "pv-nav"}>
            <ul>
              {NAV.map((n) => (
                <li key={n.href}>
                  <Link href={n.href} aria-current={n.href === path ? "page" : undefined} onClick={() => setOpen(false)}>
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      {current && current.steps.length > 0 && (
        <aside className="pv-guide" aria-label="How to use this page">
          <strong>How to use this page</strong>
          <ol>
            {current.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </aside>
      )}

      <div className="pv-content">{children}</div>

      <footer className="pv-footer">
        <p>
          Temporary preview interface for testing. Every feature works by sound and keyboard alone; the drawings are
          extras for sighted helpers. <Link href="/privacy">Privacy</Link> and <Link href="/api/health">service status</Link>.
        </p>
      </footer>
    </div>
  );
}
