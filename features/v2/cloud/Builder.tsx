"use client";

import { useState } from "react";
import { applyStep, BUILDS, recordStep, search, type CloudGraph, type CloudNode } from "@/core/v2/cloud";
import s from "../lab/v2.module.css";
import { addPart, linkParts, partName } from "./plan";
import { Simulate } from "./Simulate";
import type { PanelProps } from "./useCloud";

/** A part's name, with its id added when two parts share a name. */
const label = (g: CloudGraph, n: CloudNode) => (g.nodes.filter((m) => partName(m) === partName(n)).length > 1 ? `${partName(n)}, ${n.id}` : partName(n));

/** Level 1: guided builds. Find a part, add it, link parts and hear the plan run. */
/** `heading` replaces the level's own heading where the builder sits inside another page's section. */
export function Builder(props: PanelProps & { heading?: string }) {
  const { graph, setGraph, say, progress, setProgress } = props;
  const [pick, setPick] = useState(0);
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const build = BUILDS[pick]!;
  const done = progress.buildsDone.includes(build.id);
  const step = progress.buildSteps[build.id] ?? (done ? build.steps.length : 0);
  const now = build.steps[step];
  const hits = query.trim() ? search(query, 5) : [];

  /** Saves a change, says what happened and checks the current build step. */
  const change = (g: CloudGraph, said: string) => {
    setGraph(g);
    if (!now) return say(said);
    const r = applyStep(build, step, g);
    if (!r.pass) return say(said);
    setProgress(recordStep(progress, build.id, r));
    say(`${said} ${r.feedback} ${r.say}`);
  };

  const add = (ref: { service: string } | { actor: "user" }) => {
    const r = addPart(graph, ref);
    change(r.graph, `Added ${label(r.graph, r.node)}.`);
  };

  const connect = () => {
    if (!from || !to) return say("Choose both parts first.");
    const r = linkParts(graph, from, to);
    const name = (id: string) => label(graph, graph.nodes.find((n) => n.id === id)!);
    if (!r.ok) return say(`Link refused. ${r.reason}`);
    change(r.graph, `Linked ${name(from)} to ${name(to)}.`);
  };

  const choose = (i: number) => {
    setPick(i);
    const b = BUILDS[i]!;
    const st = progress.buildSteps[b.id] ?? (progress.buildsDone.includes(b.id) ? b.steps.length : 0);
    say(`${b.title}. ${b.goal} ${b.steps[st]?.say ?? "This build is complete."}`);
  };

  const parts = (
    <>
      <option value="">Choose a part</option>
      {graph.nodes.map((n) => (
        <option key={n.id} value={n.id}>
          {label(graph, n)}
        </option>
      ))}
    </>
  );

  return (
    <div>
      {props.heading === undefined ? <h2>Level 1: First Live Build</h2> : props.heading ? <h3>{props.heading}</h3> : null}
      <label htmlFor="cloud-build">Build</label>
      <select id="cloud-build" className={s.field} value={pick} onChange={(e) => choose(Number(e.target.value))}>
        {BUILDS.map((b, i) => (
          <option key={b.id} value={i}>
            {b.title}
            {progress.buildsDone.includes(b.id) ? ", done" : ""}
          </option>
        ))}
      </select>
      <p>
        Step {Math.min(step + 1, build.steps.length)} of {build.steps.length}: {now ? now.say : "This build is complete."}
      </p>
      {now && (
        <button type="button" onClick={() => say(now.hint)}>
          Hint
        </button>
      )}
      <h3>Find a part</h3>
      <label htmlFor="cloud-find">Find a part</label>
      <input id="cloud-find" className={s.field} type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-describedby="cloud-find-help" />
      <p id="cloud-find-help" className={s.hint}>
        Type what the part does, like hosting, database or password.
      </p>
      <button type="button" onClick={() => add({ actor: "user" })}>
        Add a visitor
      </button>
      {hits.length > 0 && (
        <ul aria-label="Parts found">
          {hits.map((h) => (
            <li key={h.service.id} className={s.row}>
              <span>
                {h.service.name}: {h.service.oneLine}
              </span>
              <button type="button" aria-label={`Add ${h.service.name}`} onClick={() => add({ service: h.service.id })}>
                Add
              </button>
            </li>
          ))}
        </ul>
      )}
      <h3 id="cloud-parts">Your plan</h3>
      {graph.nodes.length ? (
        <ul aria-labelledby="cloud-parts">
          {graph.nodes.map((n) => {
            const out = graph.edges.filter((e) => e.from === n.id).map((e) => label(graph, graph.nodes.find((m) => m.id === e.to) ?? { id: e.to }));
            return <li key={n.id}>{label(graph, n)}{out.length ? `, sends work to ${out.join(" and ")}` : ""}</li>;
          })}
        </ul>
      ) : (
        <p>No parts yet.</p>
      )}
      <fieldset>
        <legend>Connect two parts</legend>
        <label htmlFor="cloud-from">From</label>
        <select id="cloud-from" className={s.field} value={from} onChange={(e) => setFrom(e.target.value)}>
          {parts}
        </select>
        <label htmlFor="cloud-to">To</label>
        <select id="cloud-to" className={s.field} value={to} onChange={(e) => setTo(e.target.value)}>
          {parts}
        </select>
        <button type="button" onClick={connect}>
          Connect
        </button>
      </fieldset>
      <Simulate {...props} />
    </div>
  );
}
