"use client";

import { useState } from "react";
import { keyPoints, speakPoint } from "@unseen/engine";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { qrSvg } from "@/core/v2/classroom/qr";
import s from "../lab/v2.module.css";

/**
 * Classroom tools (Unseen 2.0, 1.10) for a teacher with a live class open: a QR code that opens the
 * join page with the code filled in, and a laser pointer that tells every student where to look.
 */
export function ClassTools() {
  const [code, setCode] = useState("");
  const [doc, setDoc] = useState<TactileDoc | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [x, setX] = useState("0");
  const [y, setY] = useState("0");

  const open = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.replace(/\D/g, "");
    if (!/^\d{6}$/.test(c)) return setMsg("The class code has 6 digits.");
    const res = await fetch(`/api/classrooms/${c}`, { cache: "no-store" }).catch(() => null);
    const body = res?.ok ? ((await res.json().catch(() => null)) as { snapshot?: { doc: unknown } } | null) : null;
    const parsed = body?.snapshot ? parseTactileDoc(body.snapshot.doc) : null;
    setDoc(parsed?.ok ? parsed.doc : null);
    // A code is shown only for a class that is open, so no student scans their way to nothing.
    setQr(parsed?.ok ? qrSvg(`${location.origin}/join?code=${c}`, `QR code to join class ${c}`) : null);
    if (parsed?.ok) return setMsg(`Class ${c} is open: ${parsed.doc.meta.title}. Students can scan the code.`);
    setMsg(
      !res
        ? "The class could not be reached. Check the connection and try again."
        : res.status === 404
          ? `No open class has the code ${c}. Open a live class on the Teacher page first, then type its code.`
          : "The class could not be read. Try again in a moment.",
    );
  };

  const point = async (at: [number, number]) => {
    const res = await fetch(`/api/classrooms/${code.replace(/\D/g, "")}/point`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ at }) }).catch(() => null);
    setMsg(res?.ok ? `Pointed at ${speakPoint(at)}. Students heard it.` : res?.status === 401 ? "Sign in as the class's teacher first." : "The pointer could not reach the class.");
  };

  return (
    <main id="main" className={s.page}>
      <h1>Classroom tools</h1>
      <p id="ct-help">Open a live class on the Teacher page first, then type its 6 digit code here.</p>
      <form className={s.row} onSubmit={(e) => void open(e)}>
        <label htmlFor="ct-code">Class code</label>
        <input id="ct-code" type="text" inputMode="numeric" aria-describedby="ct-help" value={code} onChange={(e) => setCode(e.target.value)} />
        <button type="submit">Show join code</button>
      </form>
      <p role="status">{msg}</p>
      {qr && (
        <section className={s.panel} aria-labelledby="ct-qr">
          <h2 id="ct-qr">Join by QR code</h2>
          <div dangerouslySetInnerHTML={{ __html: qr }} />
          <p>Students scan it with the phone camera; the join page opens with the code filled in.</p>
        </section>
      )}
      {doc && (
        <section className={s.panel} aria-labelledby="ct-point">
          <h2 id="ct-point">Laser pointer</h2>
          <p>Every student hears where you point, in words.</p>
          <ul className={s.buttons}>
            {keyPoints(doc).slice(0, 12).map((k) => (
              <li key={k.id}>
                <button type="button" onClick={() => void point([k.at[0], k.at[1]])}>Point at the {k.kind}, {speakPoint(k.at)}</button>
              </li>
            ))}
          </ul>
          <form
            className={s.row}
            onSubmit={(e) => {
              e.preventDefault();
              const at: [number, number] = [Number(x), Number(y)];
              if (at.every(Number.isFinite)) void point(at);
              else setMsg("Type two numbers.");
            }}
          >
            <label htmlFor="ct-x">x</label>
            <input id="ct-x" type="text" inputMode="decimal" value={x} onChange={(e) => setX(e.target.value)} />
            <label htmlFor="ct-y">y</label>
            <input id="ct-y" type="text" inputMode="decimal" value={y} onChange={(e) => setY(e.target.value)} />
            <button type="submit">Point here</button>
          </form>
        </section>
      )}
    </main>
  );
}
