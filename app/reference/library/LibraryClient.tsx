"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { backend } from "@/lib/backend";

interface Row {
  id: string;
  title: string;
  subject: string;
  summary: string | null;
  verification: string;
}

/** Open Tactile Library (F14): published diagrams, each checked by a teacher. Anyone can search and explore. */
export default function LibraryClient() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");

  async function search(text: string) {
    let req = backend().from("diagrams").select("id, title, subject, summary, verification").eq("status", "published");
    if (text.trim()) req = req.textSearch("search", text.trim(), { type: "websearch", config: "english" });
    const { data, error } = await req.order("created_at", { ascending: false }).limit(50);
    setError(error ? "The library could not be loaded. Please try again." : "");
    setRows((data as Row[] | null) ?? []);
  }

  useEffect(() => {
    // Load on mount; every state update happens after the network await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void search("");
  }, []);

  return (
    <main id="main">
      <h1>Open Tactile Library</h1>
      <p>Diagrams that a teacher has checked and shared. Open any of them to explore by sound.</p>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void search(q);
        }}
      >
        <label>
          Search <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="parabola, circuit, tree" />
        </label>{" "}
        <button type="submit">Search</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div aria-live="polite">
        {rows === null ? (
          <p>Loading the library.</p>
        ) : rows.length === 0 ? (
          <p>No published diagrams match. Teachers publish diagrams from the teacher page.</p>
        ) : (
          <>
            <p>{rows.length} diagram{rows.length === 1 ? "" : "s"}.</p>
            <ul>
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/reference/explore?diagram=${r.id}`}>{r.title}</Link> ({r.subject.replace(/\./g, ", ")}, checked by a teacher)
                  {r.summary && <p>{r.summary}</p>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
