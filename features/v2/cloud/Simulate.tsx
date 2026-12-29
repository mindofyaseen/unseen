"use client";

import { useState } from "react";
import { BLUEPRINTS, METRICS, simulate, whatIf, type SimMetrics } from "@/core/v2/cloud";
import { chunkFacts } from "@/core/v2/neuro";
import s from "../lab/v2.module.css";
import { partName, PLAY_TRAFFIC, simFacts } from "./plan";
import type { PanelProps } from "./useCloud";

/** Runs the plan in the teaching model, asks what if a part is removed and opens a finished blueprint. */
export function Simulate({ graph, setGraph, say }: PanelProps) {
  const [metrics, setMetrics] = useState<SimMetrics | null>(null);
  const [gone, setGone] = useState("");
  const [bp, setBp] = useState(0);

  const run = () => {
    try {
      const m = simulate(graph, PLAY_TRAFFIC);
      setMetrics(m);
      say(simFacts(m).join(" "));
    } catch {
      setMetrics(null);
      say("This plan cannot run yet. Add a visitor and link it to a part first.");
    }
  };

  const tryRemove = () => {
    if (!gone) return say("Choose a part to remove first.");
    try {
      const r = whatIf(graph, PLAY_TRAFFIC, { kind: "removeNode", id: gone });
      say((chunkFacts(r.plainSummary)[0] ?? ["Nothing would change."]).join(" "));
    } catch {
      say("This plan cannot run yet, so there is nothing to compare.");
    }
  };

  const open = () => {
    const b = BLUEPRINTS[bp]!;
    setGraph(b.graph);
    setMetrics(null);
    setGone("");
    say(`Opened the ${b.title} blueprint with ${b.graph.nodes.length} parts. ${(chunkFacts(b.story)[0] ?? []).join(" ")}`);
  };

  return (
    <section aria-labelledby="cloud-sim-h">
      <h3 id="cloud-sim-h">Run the plan</h3>
      <button type="button" onClick={run}>
        Simulate
      </button>
      {metrics && (
        <table>
          <caption>Results for {PLAY_TRAFFIC.rps} requests each second from one nearby city</caption>
          <thead>
            <tr>
              <th scope="col">Measure</th>
              <th scope="col">Value</th>
            </tr>
          </thead>
          <tbody>
            {METRICS.map((m) => (
              <tr key={m.key}>
                <th scope="row">{m.label}</th>
                <td>
                  {Math.round(metrics[m.key])}
                  {m.unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className={s.row}>
        <label htmlFor="cloud-gone">What if I remove</label>
        <select id="cloud-gone" className={s.field} value={gone} onChange={(e) => setGone(e.target.value)}>
          <option value="">Choose a part</option>
          {graph.nodes.map((n) => (
            <option key={n.id} value={n.id}>
              {partName(n)}, {n.id}
            </option>
          ))}
        </select>
        <button type="button" onClick={tryRemove}>
          Ask what if
        </button>
      </div>
      <div className={s.row}>
        <label htmlFor="cloud-bp">Blueprint</label>
        <select id="cloud-bp" className={s.field} value={bp} onChange={(e) => setBp(Number(e.target.value))}>
          {BLUEPRINTS.map((b, i) => (
            <option key={b.id} value={i}>
              {b.title}
            </option>
          ))}
        </select>
        <button type="button" onClick={open}>
          Open blueprint
        </button>
      </div>
    </section>
  );
}
