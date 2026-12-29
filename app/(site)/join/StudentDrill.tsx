"use client";

import { useState } from "react";
import type { StudentDrillState } from "@/core/v2/cloud/drill";
import { IDLE, RequestStatus, type RequestState } from "@/components/ui/Request";
import { FIX_LINES, FIX_LINE_MAX, cleanChanges, crisisBriefing, fixBody } from "./drill";
import s from "@/components/page/paper.module.css";

/**
 * Outage drill on the join page: the crisis briefing, a fix of up to 5 short change lines and Send
 * my fix. What is said when the drill starts and ends is said by the join page.
 */
export function StudentDrill({
  code,
  name,
  state,
  onSent,
  say,
}: {
  code: string;
  name: string;
  state: StudentDrillState;
  onSent: (drillId: string) => void;
  say: (text: string, priority?: "polite" | "assertive") => void;
}) {
  const [lines, setLines] = useState<string[]>([""]);
  const [sent, setSent] = useState<RequestState>(IDLE);
  const d = state.drill;
  if (!d) return null;
  const brief = crisisBriefing(d.scenarioId);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const changes = cleanChanges(lines);
    if (!d || !changes.length) {
      setSent({ kind: "error", message: "Write at least one change first." });
      return say("Write at least one change first.", "assertive");
    }
    setSent({ kind: "pending", label: "Sending your fix" });
    const res = await fetch(`/api/classrooms/${code}/signals`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(fixBody(name, d.drillId, changes)),
    }).catch(() => null);
    if (res?.ok) {
      setSent({ kind: "done", label: "Delivered", detail: "Your teacher has your fix." });
      say("Delivered: your fix.");
      onSent(d.drillId);
    } else {
      const why = res?.status === 409 ? "The drill is already over." : "Your fix did not reach your teacher. Send it again.";
      setSent({ kind: "error", message: why });
      say(why, "assertive");
    }
  }

  return (
    <section aria-labelledby="drill-h">
      <h2 id="drill-h" className={s.h2}>
        Practice outage: {brief?.title ?? d.scenarioId.replace(/-/g, " ")}
      </h2>
      {d.resolved ? (
        <p>{d.by ? `Fixed. ${d.by} found the fix.` : "The outage is closed."}</p>
      ) : (
        <>
          {brief?.breaths.map((b, i) => <p key={i}>{b}</p>)}
          <form onSubmit={(e) => void send(e)} aria-label="My fix">
            {lines.map((l, i) => (
              <label key={i} className={s.field}>
                Change {i + 1}
                <input
                  value={l}
                  maxLength={FIX_LINE_MAX}
                  placeholder={i === 0 ? "Add a cache in front of the database" : undefined}
                  onChange={(e) => setLines((old) => old.map((x, j) => (j === i ? e.target.value : x)))}
                />
              </label>
            ))}
            <p className={s.row}>
              {lines.length < FIX_LINES && (
                <button type="button" className="btn btn-secondary" onClick={() => setLines((old) => [...old, ""])}>
                  Add another change
                </button>
              )}
              <button type="submit" className="btn btn-primary" disabled={sent.kind === "pending"}>
                {state.submitted ? "Send my fix again" : "Send my fix"}
              </button>
            </p>
            <RequestStatus state={sent} />
          </form>
        </>
      )}
    </section>
  );
}
