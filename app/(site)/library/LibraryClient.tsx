"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { CHECK_WORDS, type Check } from "@/components/lab/checks";
import { PAGES } from "@/components/page/pages";
import { Figure } from "@/components/lab/Figure";
import { spokenTitle } from "@/components/lab/format";
import { useSpeaker } from "@/components/learn/useSpeaker";
import { MathText } from "@/components/ui/MathText";
import { named } from "@/components/ui/named";
import { RequestStatus } from "@/components/ui/Request";
import { useMedia } from "@/components/ui/useMedia";
import { backend } from "@/lib/backend";
import s from "@/components/page/paper.module.css";
import l from "./library.module.css";

interface Row {
  id: string;
  title: string;
  subject: string;
  summary: string | null;
  verification: Check;
  doc: TactileDoc | null;
}

/** Rows shown at first and added by each Show more, and the most a page ever holds. */
const PAGE = 20;
const MOST = 200;
/** Words to try next: the first one the phrase does not already have. */
const NEARBY = ["parabola", "circuit", "triangle"];

/** Published diagrams that match a phrase (Data API, row level security: published rows only). */
async function search(q: string, count: number) {
  let req = backend()
    .from("diagrams")
    .select("id, title, subject, summary, verification, doc")
    .eq("status", "published");
  if (q)
    req = req.textSearch("search", q, { type: "websearch", config: "english" });
  // One more than is shown, to know whether there are more.
  const { data, error } = await req
    .order("updated_at", { ascending: false })
    .limit(count + 1);
  if (error) throw error;
  const found = (data ?? []) as Row[];
  return {
    more: found.length > count,
    rows: found.slice(0, count).map((r) => {
      const parsed = parseTactileDoc(r.doc);
      return { ...r, doc: parsed.ok ? parsed.doc : null };
    }),
  };
}

/** The page's address for a phrase and a number of rows, so Back returns to the same place. */
function address(q: string, count = PAGE) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (count > PAGE) p.set("show", String(count));
  return `/library${p.size ? `?${p}` : ""}`;
}

/**
 * The Library (design plan, "16 Library"): "Find a diagram you can use now." Search diagrams first,
 * one word to try, the count said once, then rows with title, subject, a one-line explanation, the
 * check in words, a small still plot where it fits and Open in Explore. No match says so with the
 * phrase and offers a nearby word, Clear search and Equation. The phrase and the number of rows live in
 * the address, so Back restores them.
 */
export function LibraryClient() {
  const router = useRouter();
  const query = useSearchParams();
  const q = query.get("q") ?? "";
  const count = Math.min(MOST, Math.max(PAGE, Number(query.get("show")) || 0));
  const wide = useMedia("(min-width: 768px)");
  const { regions, settle } = useSpeaker();
  const [text, setText] = useState(q);
  const [attempt, setAttempt] = useState(0);
  const asked = `${q}|${count}|${attempt}`;
  const [found, setFound] = useState<{
    asked: string;
    q: string;
    rows: Row[] | null;
    more: boolean;
    failed: boolean;
  } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  /** Rows already there when Show more was pressed: focus goes to the first one after them. */
  const before = useRef<number | null>(null);

  useEffect(() => {
    let live = true;
    void search(q, count)
      .then(({ rows, more }) => {
        if (!live) return;
        setFound({ asked, q, rows, more, failed: false });
        if (q || count > PAGE) settle(`${howMany(rows.length, more, q)}.`);
      })
      .catch(
        () =>
          live &&
          // Rows already found stay on the page: only what was asked for now is missing.
          setFound((was) => ({
            asked,
            q,
            rows: was?.q === q ? was.rows : null,
            more: was?.q === q && was.more,
            failed: true,
          })),
      );
    return () => {
      live = false;
    };
  }, [asked, q, count, settle]);

  const go = (phrase: string) => {
    setText(phrase);
    const next = phrase.trim();
    // The same phrase again is a new try, for example once the connection is back.
    if (next === q) setAttempt((n) => n + 1);
    else router.replace(address(next), { scroll: false });
  };
  const waiting = found?.asked !== asked;
  const rows = found?.q === q ? found.rows : null;
  const near = NEARBY.find((w) => !q.toLowerCase().includes(w)) ?? NEARBY[0]!;

  useEffect(() => {
    if (before.current === null || !rows || rows.length <= before.current)
      return;
    list.current?.children[before.current]?.querySelector("a")?.focus();
    before.current = null;
  }, [rows]);

  return (
    <main id="main" className={s.main}>
      {regions}
      <p className={s.eyebrow}>{PAGES.explore.title}</p>
      <h1 className={s.title}>{PAGES.library.title}</h1>
      <p className={s.lede}>
        Diagrams that teachers have shared. Open one to hear it.
      </p>

      <form
        role="search"
        className={l.search}
        onSubmit={(e) => {
          e.preventDefault();
          go(text);
        }}
      >
        <label className={s.field}>
          Search diagrams
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="quadratic vertex"
            autoComplete="off"
          />
        </label>
        <button type="submit" className="btn btn-primary">
          Search
        </button>
      </form>
      {!q && (
        <p className={s.muted}>
          Not sure where to start?{" "}
          <button type="button" className="btn-link" onClick={() => go(near)}>
            Try {near}
          </button>
        </p>
      )}

      {rows && (
        <p className={s.count}>{howMany(rows.length, found!.more, q)}</p>
      )}
      {rows?.length === 0 && (
        <div className={l.empty}>
          <p>
            {q
              ? `No diagrams match "${q}". Try "${near}", or make a graph from an equation.`
              : "No diagrams are published yet. Make one from an equation, or open a built-in example under Hear a graph."}
          </p>
          <p className={s.row}>
            {q && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => go(near)}
                >
                  Try {near}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => go("")}
                >
                  Clear search
                </button>
              </>
            )}
            <Link href="/equation" className="btn btn-secondary">
              Make one from an equation
            </Link>
          </p>
        </div>
      )}
      {!!rows?.length && (
        <ol ref={list} className={l.results} aria-label="Diagrams">
          {rows.map((r) => (
            <li key={r.id} className={`${l.row} ${s.whole}`}>
              {wide && r.doc && <Figure doc={r.doc} className={l.mini} />}
              <div className={l.text}>
                <p className={s.rowTitle}>
                  <MathText text={r.title} />
                </p>
                <p className={s.rowMeta}>
                  <span>
                    {r.subject.replace(/\./g, ", ").replace(/_/g, " ")}
                  </span>
                  <span>{CHECK_WORDS[r.verification]}</span>
                </p>
                {(r.summary ?? r.doc?.narration?.summary) && (
                  <p className={l.summary}>
                    {r.summary ?? r.doc?.narration?.summary}
                  </p>
                )}
              </div>
              <Link
                href={`/explore?diagram=${r.id}`}
                className="btn btn-secondary"
                {...named("Open and hear", spokenTitle(r.title))}
              />
            </li>
          ))}
        </ol>
      )}

      {waiting ? (
        <RequestStatus
          state={{ kind: "pending", label: "Searching the Library" }}
        />
      ) : found.failed ? (
        <>
          <RequestStatus
            state={{
              kind: "error",
              message:
                "The library cannot be reached right now. The built-in examples always work.",
              fix: { href: "/explore", label: "Hear a graph" },
            }}
          />
          <p>
            <button
              type="button"
              className="btn-link"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Try again
            </button>
          </p>
        </>
      ) : (
        found.more &&
        count < MOST && (
          <p className={l.more}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                before.current = rows?.length ?? null;
                router.replace(address(q, count + PAGE), { scroll: false });
              }}
            >
              Show more
            </button>
          </p>
        )
      )}
    </main>
  );
}

/** How many were found, once, in words: "3 diagrams for circuit", "The newest 20 diagrams". */
function howMany(n: number, more: boolean, q: string): string {
  const diagrams = `diagram${n === 1 ? "" : "s"}`;
  if (!q)
    return more ? `The newest ${n} ${diagrams}` : `${n} published ${diagrams}`;
  if (!n) return `No diagrams match "${q}"`;
  return `${more ? `The first ${n}` : n} ${diagrams} for "${q}"`;
}
