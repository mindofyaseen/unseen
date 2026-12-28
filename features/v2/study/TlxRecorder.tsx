"use client";

import { useEffect, useState } from "react";
import { TLX_SCALES, makeSession, sessionsCsv, summary, type TlxRatings, type TlxSession } from "@/core/v2/study/tlx";
import s from "../lab/v2.module.css";

const KEY = "unseen.v2.tlx";
const load = (): TlxSession[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as TlxSession[];
  } catch {
    return [];
  }
};

/** NASA-TLX recorder (Unseen 2.0, 5.2). Kept on this device only. */
export function TlxRecorder() {
  const [list, setList] = useState<TlxSession[]>([]);
  const [condition, setCondition] = useState("layers on");
  const [task, setTask] = useState("find the vertex");
  const [ratings, setRatings] = useState<TlxRatings>(() => Object.fromEntries(TLX_SCALES.map((x) => [x.id, 50])) as TlxRatings);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setList(load()), 0);
    return () => clearTimeout(t);
  }, []);
  const save = () => {
    const r = makeSession({ condition, task, ratings });
    if ("error" in r) return setMsg(r.error);
    const next = [...list, r];
    setList(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage full or private: the session still shows until the page closes.
    }
    setMsg(`Saved session ${r.code}: Raw TLX ${r.rawTlx}.`);
  };
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([sessionsCsv(list)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "unseen-tlx.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const sum = summary(list);
  return (
    <main id="main" className={s.page}>
      <h1>Workload recorder (NASA-TLX)</h1>
      <p>After a task, the student rates six things from 0 to 100. No names, ages or schools are asked, and everything stays on this device until you export it.</p>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className={s.row}>
          <label htmlFor="tlx-condition">Condition</label>
          <input id="tlx-condition" type="text" value={condition} onChange={(e) => setCondition(e.target.value)} />
        </div>
        <div className={s.row}>
          <label htmlFor="tlx-task">Task</label>
          <input id="tlx-task" type="text" value={task} onChange={(e) => setTask(e.target.value)} />
        </div>
        {TLX_SCALES.map((x) => (
          <div className={s.row} key={x.id}>
            <label htmlFor={`tlx-${x.id}`}>{x.name}: {x.question} ({x.low} 0, {x.high} 100)</label>
            <input
              id={`tlx-${x.id}`}
              type="range"
              min={0}
              max={100}
              step={5}
              value={ratings[x.id]}
              aria-valuetext={`${ratings[x.id]}`}
              onChange={(e) => setRatings({ ...ratings, [x.id]: Number(e.target.value) })}
            />
            <output htmlFor={`tlx-${x.id}`}>{ratings[x.id]}</output>
          </div>
        ))}
        <div className={s.row}>
          <button type="submit">Save this session</button>
          <button type="button" onClick={exportCsv} disabled={!list.length}>Export CSV</button>
        </div>
      </form>
      <p role="status">{msg}</p>
      <h2>Results</h2>
      {sum === "pending" ? (
        <p>Pending: no session is recorded yet.</p>
      ) : (
        <div className={s.scroll} tabIndex={0} role="region" aria-label="Table, scrolls sideways"><table>
          <caption>Mean Raw TLX by condition</caption>
          <thead><tr><th scope="col">Condition</th><th scope="col">Sessions</th><th scope="col">Mean Raw TLX</th></tr></thead>
          <tbody>{sum.map((r) => <tr key={r.condition}><td>{r.condition}</td><td>{r.sessions}</td><td>{r.meanRawTlx}</td></tr>)}</tbody>
        </table></div>
      )}
    </main>
  );
}
