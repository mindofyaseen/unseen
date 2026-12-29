"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { teacherDrillStart, type TeacherDrillEvent } from "@/core/v2/cloud/drill";
import { IDLE, RequestStatus, type RequestState } from "@/components/ui/Request";
import type { StudentFixEvent } from "@/lib/classroomProtocol";
import { call } from "./api";
import {
  CRISIS_OPTIONS,
  NOBODY,
  newDrillId,
  resolveBody,
  resolverNames,
  stepTeacherDrill,
  triggerBody,
} from "./drill";
import s from "@/components/page/paper.module.css";
import t from "./teacher.module.css";

/**
 * Outage drill (AWS Playground by Ear) for the live class: the teacher breaks one crisis for the
 * whole class, hears each student's fix as it arrives and calls the drill fixed by one student or
 * by nobody. The live section hands fixes in through `fixesRef`.
 */
export function DrillPanel({
  code,
  say,
  fixesRef,
}: {
  code: string;
  say: (text: string, priority?: "polite" | "assertive") => void;
  fixesRef: RefObject<((e: StudentFixEvent) => void) | null>;
}) {
  const [drill, setDrill] = useState(teacherDrillStart);
  const now = useRef(drill);
  const [scenario, setScenario] = useState(CRISIS_OPTIONS[0]!.id);
  const [by, setBy] = useState(NOBODY);
  const [state, setState] = useState<RequestState>(IDLE);

  function hear(event: TeacherDrillEvent) {
    const step = stepTeacherDrill(now.current, event, Date.now());
    now.current = step.state;
    setDrill(step.state);
    if (step.line) say(step.line);
  }
  useEffect(() => {
    fixesRef.current = hear;
    return () => void (fixesRef.current = null);
  });

  async function post(body: object, label: string) {
    setState({ kind: "pending", label });
    const r = await call<unknown>("POST", `/api/classrooms/${code}/drill`, body);
    if (!r.ok) {
      setState({ kind: "error", message: `The drill did not change. ${r.error}` });
      return false;
    }
    setState(IDLE);
    return true;
  }
  async function start() {
    const drillId = newDrillId();
    if (await post(triggerBody(drillId, scenario), "Starting the drill"))
      hear({ type: "trigger_outage", version: 0, drillId, scenarioId: scenario });
  }
  async function resolve() {
    const d = now.current.drill;
    if (!d || !(await post(resolveBody(d.drillId, by), "Closing the drill"))) return;
    hear({ type: "outage_resolved", version: 0, drillId: d.drillId, by: by || null });
    setBy(NOBODY);
  }

  const running = !!drill.drill && !drill.drill.resolved;
  const names = resolverNames(drill);
  return (
    <section aria-labelledby="drill-h">
      <h3 id="drill-h" className={s.h3}>
        Outage drill
      </h3>
      {!running ? (
        <div className={t.form}>
          <label className={s.field}>
            Crisis
            <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
              {CRISIS_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <p className={s.row}>
            <button type="button" className="btn btn-secondary" disabled={state.kind === "pending"} onClick={() => void start()}>
              Start drill
            </button>
          </p>
        </div>
      ) : (
        <div className={t.form}>
          <h4 className={s.muted}>Fixes from students</h4>
          {drill.submissions.length === 0 ? (
            <p className={s.muted}>No fixes yet.</p>
          ) : (
            <ul aria-live="off">
              {drill.submissions.map((f) => (
                <li key={f.name}>
                  <strong>{f.name}</strong>: {f.changes.join("; ")}
                </li>
              ))}
            </ul>
          )}
          <label className={s.field}>
            Fixed by
            <select value={by} onChange={(e) => setBy(e.target.value)}>
              <option value={NOBODY}>Nobody</option>
              {names.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <p className={s.row}>
            <button type="button" className="btn btn-secondary" disabled={state.kind === "pending"} onClick={() => void resolve()}>
              Resolve drill
            </button>
          </p>
        </div>
      )}
      <RequestStatus state={state} />
    </section>
  );
}
