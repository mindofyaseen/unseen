"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { speakPoint } from "@unseen/engine";
import { readCheckLink, type CheckResult } from "@/core/v2/share/checkLink";
import { announceLayer } from "@/core/v2/layers/layers";
import s from "../lab/v2.module.css";

/** What a teacher sees when a student shares a check link (Unseen 2.0, 1.12). Checked on this device. */
export function CheckPage() {
  const [r, setR] = useState<CheckResult | null>(null);
  useEffect(() => {
    let live = true;
    void readCheckLink(location.hash).then((x) => live && setR(x));
    return () => {
      live = false;
    };
  }, []);
  if (!r) return <main id="main" className={s.page}><h1>Check a shared diagram</h1><p>Checking the diagram on this device.</p></main>;
  if (!r.ok) return <main id="main" className={s.page}><h1>Check a shared diagram</h1><p role="alert">{r.problem}</p></main>;
  const g = r.gate;
  return (
    <main id="main" className={s.page}>
      <h1>Check: {r.doc.meta.title}</h1>
      <p className={s.badge} role="status">
        {r.matches ? `Fingerprint ${r.fingerprint} matches: this is the diagram the student shared.` : `Fingerprint ${r.fingerprint} does not match the link: the link was changed.`}
      </p>
      {g.ok ? (
        <>
          <p>It passed every check, so the sound, the Braille and every print come from this exact diagram.</p>
          <h2>What each layer gives</h2>
          <ul>{([1, 2, 3] as const).map((n) => <li key={n}>{announceLayer(g.scene, n)}</li>)}</ul>
          <h2>Key points</h2>
          <ul>{g.scene.keyPoints.map((k) => <li key={k.id}>{k.kind} at {speakPoint(k.at)}</li>)}</ul>
          {g.scene.gaps.length > 0 && (
            <>
              <h2>Where curves are not drawn</h2>
              <ul>{g.scene.gaps.map((x, i) => <li key={i}>{x.elementId}: {x.kind.replace("_", " ")} from x {x.from} to {x.to}</li>)}</ul>
            </>
          )}
          {g.warnings.length > 0 && (
            <>
              <h2>Warnings</h2>
              <ul>{g.warnings.map((w, i) => <li key={i}>{w.message}</li>)}</ul>
            </>
          )}
        </>
      ) : (
        <div role="alert"><p>It did not pass the check:</p><ul>{g.issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul></div>
      )}
      <p><Link href="/v2/lab">Open the Unseen 2.0 Lab</Link></p>
    </main>
  );
}
