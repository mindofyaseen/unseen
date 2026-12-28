"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TOPICS } from "@unseen/curriculum";
import { BOARDS, confirmKey, syllabusCsv, syllabusRows, type BoardId } from "@/core/v2/syllabus/boards";
import s from "../lab/v2.module.css";

/** Syllabus mapping (Unseen 2.0, 4.1). Rows stay "to confirm" until a teacher writes the chapter. */
export function SyllabusPage() {
  const [board, setBoard] = useState<BoardId>("punjab");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const rows = syllabusRows(TOPICS, board);
  useEffect(() => {
    // Read after the first paint, so the page the server sends and the first one here are the same.
    const t = setTimeout(() => {
      const saved: Record<string, string> = {};
      for (const b of BOARDS)
        for (const r of syllabusRows(TOPICS, b.id)) {
          try {
            const v = localStorage.getItem(confirmKey(b.id, r.topicId));
            if (v) saved[`${b.id}:${r.topicId}`] = v;
          } catch {
            // No storage.
          }
        }
      setNotes((n) => ({ ...saved, ...n }));
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const note = (id: string) => notes[`${board}:${id}`] ?? "";
  const setNote = (id: string, v: string) => {
    setNotes({ ...notes, [`${board}:${id}`]: v });
    try {
      if (v.trim()) localStorage.setItem(confirmKey(board, id), v.trim().slice(0, 60));
      else localStorage.removeItem(confirmKey(board, id));
    } catch {
      // Private mode.
    }
  };
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([syllabusCsv(rows, Object.fromEntries(rows.map((r) => [r.topicId, note(r.topicId)]).filter(([, v]) => v)))], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `unseen-syllabus-${board}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <main id="main" className={s.page}>
      <h1>Syllabus</h1>
      <p>Which class and subject each lesson belongs to on your board. Chapter numbers change between editions, so write the chapter from your own book; it is kept on this device.</p>
      <div className={s.row}>
        <label htmlFor="sy-board">Board</label>
        <select id="sy-board" value={board} onChange={(e) => setBoard(e.target.value as BoardId)}>
          {BOARDS.map((b) => <option key={b.id} value={b.id}>{b.name}: {b.body}</option>)}
        </select>
        <button type="button" onClick={exportCsv}>Export CSV</button>
      </div>
      <div className={s.scroll} tabIndex={0} role="region" aria-label="Table, scrolls sideways"><table>
        <caption>{BOARDS.find((b) => b.id === board)!.body}</caption>
        <thead><tr><th scope="col">Lesson</th><th scope="col">Class</th><th scope="col">Subject</th><th scope="col">Chapter in your book</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.topicId}>
              <th scope="row"><Link href={`/learn/${r.topicId}`}>{r.topic}</Link></th>
              <td>{r.classes}</td>
              <td>{r.subject}</td>
              <td>
                <label className="sr-only" htmlFor={`sy-${r.topicId}`}>Chapter for {r.topic}</label>
                <input id={`sy-${r.topicId}`} type="text" value={note(r.topicId)} placeholder="to confirm" onChange={(e) => setNote(r.topicId, e.target.value)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </main>
  );
}
