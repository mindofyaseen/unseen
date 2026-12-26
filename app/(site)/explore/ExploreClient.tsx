"use client";

import { MathText } from "@/components/ui/MathText";
import { PAGES } from "@/components/page/pages";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { PRESET_CATEGORIES, presets, verifyTactileDoc } from "@unseen/engine";
import {
  parseTactileDoc,
  type EmbedSource,
  type TactileDoc,
} from "@unseen/tactile-schema";
import { Report } from "@/components/lab/Report";
import { CHECK_WORDS, withCheck, type Check } from "@/components/lab/checks";
import { DiagramLab } from "@/components/lab/DiagramLab";
import { printMath, spokenTitle } from "@/components/lab/format";
import { LOCAL_DOC_EVENT, LOCAL_DOC_KEY } from "@/components/lab/localDoc";
import { useSharedDoc } from "@/components/lab/sharedDoc";
import { sourceFor, type DocSource } from "@/components/lab/source";
import { savedDocFor } from "@/components/offline/openable";
import { stage } from "@/components/stage/store";
import { Icon } from "@/components/ui/Icon";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { useOrigin } from "@/components/ui/origin";
import { backend } from "@/lib/backend";
import { FILM_DOC_ID, filmDoc } from "@/scenes/film/director";
import s from "./explore.module.css";

interface Choice {
  doc: TactileDoc;
  category: string;
  /** Where the server can load it from; set for diagrams loaded from a photo, the library or a lesson. */
  loadedFrom?: DocSource;
  /** What the page's URL says to reopen it. */
  query: string;
  /** A photo review's open questions, said again beside the export (Design Plan, "Result and budget"). */
  caution?: string | null;
}

const YOURS = { id: "yours", title: "Yours" };

/** The built-in choices: the film's graph first, then every preset in its category. Built once. */
let builtInChoices: Choice[] | null = null;
function builtIn(): Choice[] {
  builtInChoices ??= [
    { doc: filmDoc(), category: "functions", query: "" },
    ...presets().map((p) => ({
      doc: p.doc,
      category: p.category,
      query: `?preset=${encodeURIComponent(p.doc.id)}`,
    })),
  ];
  return builtInChoices;
}

/** What was asked for is not there, or no server said whether it is: two different things to tell a learner. */
const MISSING = new Error("missing");
const UNANSWERED = new Error(
  "The server did not answer, so this cannot be opened right now. Try again in a moment.",
);
const POINT_KEY = "unseen.point:";
/** Where the point was left on a diagram in this tab, or null. */
const readPoint = (id: string): [number, number] | null => {
  try {
    const v = JSON.parse(
      sessionStorage.getItem(POINT_KEY + id) ?? "null",
    ) as unknown;
    return Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)
      ? [v[0] as number, v[1] as number]
      : null;
  } catch {
    return null;
  }
};
const keepPoint = (id: string, at: [number, number]) => {
  try {
    sessionStorage.setItem(POINT_KEY + id, JSON.stringify(at));
  } catch {
    // Private mode: Back starts at the beginning of the curve.
  }
};

const readLocal = (): TactileDoc | null => {
  try {
    const parsed = parseTactileDoc(
      JSON.parse(sessionStorage.getItem(LOCAL_DOC_KEY) ?? "null"),
    );
    return parsed.ok ? parsed.doc : null;
  } catch {
    return null;
  }
};

/**
 * Explore STEM (design plan, "02 Explore STEM"): a compact chooser before the title, the diagram's
 * title, description and verification status, the Diagram Lab, then the full verification report.
 * Opens the film's graph when nothing was chosen, so Home's "Explore this graph" lands on the same
 * line with the point where the learner left it.
 */
export function ExploreClient() {
  const router = useRouter();
  const query = useSearchParams();
  const presetId = query.get("preset");
  const job = query.get("job");
  const library = query.get("diagram");
  const wantsLocal = query.get("local") === "1";
  const shared = useSharedDoc();
  const origin = useOrigin();
  // Where the learner was choosing from, so a diagram that cannot open leads back to the same results.
  const results = origin?.href.startsWith("/library") ? origin.href : null;
  // A diagram handed over in this tab (Equation, draw by ear); read again when Explore is told to.
  const [local, setLocal] = useState<TactileDoc | null>(() =>
    wantsLocal ? readLocal() : null,
  );
  // A photo result or a library diagram, once fetched, with anything to say about how it was opened.
  const [fetched, setFetched] = useState<{
    key: string;
    choice: Choice | null;
    note?: RequestState;
  } | null>(null);
  const [announce, setAnnounce] = useState("");
  // The point the film left on its graph travels in (Motion Guide, "What travels"). Home writes it
  // as it closes, which can be just after this page first renders, so it is read from the store.
  const handover = useSyncExternalStore(
    stage.subscribe,
    () => stage.get().handover,
    () => null,
  );

  useEffect(() => {
    const onLocal = () => setLocal(readLocal());
    addEventListener(LOCAL_DOC_EVENT, onLocal);
    return () => removeEventListener(LOCAL_DOC_EVENT, onLocal);
  }, []);

  const fetchKey = job ? `job:${job}` : library ? `diagram:${library}` : null;
  useEffect(() => {
    if (!fetchKey) return;
    let live = true;
    const done = (choice: Choice | null, note?: RequestState) => {
      if (!live) return;
      setFetched({ key: fetchKey, choice, note });
      if (choice) setAnnounce(`Showing ${spokenTitle(choice.doc.meta.title)}.`);
    };
    /** It could not be fetched: the copy kept with a saved tour, else the real reason. */
    const orSaved = async (
      choice: Pick<Choice, "loadedFrom" | "query">,
      why: { offline: string; online: string },
      fix: { href: string; label: string; back?: boolean },
    ) => {
      const saved = await savedDocFor(choice.query);
      if (saved)
        return done(
          { doc: saved, category: YOURS.id, ...choice },
          {
            kind: "done",
            label: "Saved copy",
            detail:
              "Opened from this device, as it was when you saved its tour.",
          },
        );
      done(null, {
        kind: "error",
        message: `${navigator.onLine ? why.online : why.offline} The film's graph is open instead.`,
        fix,
      });
    };
    if (job)
      void fetch(`/api/ai/jobs/${encodeURIComponent(job)}`)
        .then((r) =>
          r.ok
            ? (r.json() as Promise<{
                doc?: unknown;
                crosscheck?: { mismatches?: unknown[] } | null;
              }>)
            : Promise.reject(r.status === 404 ? MISSING : UNANSWERED),
        )
        .then((j) => {
          const parsed = parseTactileDoc(j.doc);
          if (!parsed.ok) throw MISSING;
          done({
            doc: parsed.doc,
            category: YOURS.id,
            loadedFrom: { kind: "job", id: job },
            query: `?job=${encodeURIComponent(job)}`,
            caution: j.crosscheck?.mismatches?.length
              ? `The photo review left ${j.crosscheck.mismatches.length} difference${j.crosscheck.mismatches.length === 1 ? "" : "s"} unresolved. Check ${j.crosscheck.mismatches.length === 1 ? "it" : "them"} before printing.`
              : null,
          });
        })
        .catch((e: unknown) =>
          orSaved(
            {
              loadedFrom: { kind: "job", id: job },
              query: `?job=${encodeURIComponent(job)}`,
            },
            {
              offline:
                "You are offline, so your photo result cannot be opened.",
              online:
                e === MISSING
                  ? "The photo result could not be opened. It may have expired or not be finished yet."
                  : UNANSWERED.message,
            },
            { href: "/photo", label: "Back to Photo" },
          ),
        );
    else if (library)
      void Promise.resolve()
        .then(() =>
          backend()
            .from("diagrams")
            .select("doc, verification")
            .eq("id", library)
            .maybeSingle(),
        )
        .then(({ data, error }: { data: unknown; error: unknown }) => {
          if (error) throw UNANSWERED;
          const row = data as { doc: unknown; verification: Check } | null;
          const parsed = parseTactileDoc(row?.doc);
          if (!row || !parsed.ok) throw MISSING;
          done({
            doc: withCheck(parsed.doc, row.verification),
            category: YOURS.id,
            loadedFrom: { kind: "library", id: library },
            query: `?diagram=${encodeURIComponent(library)}`,
          });
        })
        .catch((e: unknown) =>
          orSaved(
            {
              loadedFrom: { kind: "library", id: library },
              query: `?diagram=${encodeURIComponent(library)}`,
            },
            {
              offline:
                "You are offline, so that library diagram cannot be opened.",
              online:
                e === MISSING
                  ? "That library diagram could not be opened. Its teacher may have made it private or removed it."
                  : UNANSWERED.message,
            },
            results
              ? { href: results, label: "Back to the results", back: true }
              : { href: "/library", label: "Search the diagram library" },
          ),
        );
    return () => {
      live = false;
    };
  }, [fetchKey, job, library, results]);

  const loaded = fetched?.key === fetchKey ? fetched : null;
  /** Until what was asked for is here, no other diagram stands in its place. */
  const waiting = fetchKey !== null && !loaded;
  const yours: Choice[] = [
    ...(loaded?.choice ? [loaded.choice] : []),
    ...(shared && "doc" in shared
      ? [{ doc: shared.doc, category: YOURS.id, query: shared.hash }]
      : []),
    ...(local && wantsLocal
      ? [{ doc: local, category: YOURS.id, query: "?local=1" }]
      : []),
  ];
  const choices = [...yours, ...builtIn()];
  const loading: RequestState = waiting
    ? {
        kind: "pending",
        label: job
          ? "Opening your photo result"
          : "Opening the library diagram",
      }
    : shared && "error" in shared
      ? { kind: "error", message: shared.error }
      : (loaded?.note ?? IDLE);
  const choice =
    yours[0] ??
    choices.find((c) => c.doc.id === presetId) ??
    choices.find((c) => c.doc.id === FILM_DOC_ID)!;
  const doc = choice.doc;
  const categories = [
    ...(yours.length ? [YOURS] : []),
    ...PRESET_CATEGORIES.filter((c) =>
      choices.some((x) => x.category === c.id),
    ),
  ];
  const inCategory = choices.filter((c) => c.category === choice.category);
  // The point travels in from the film on its own graph; otherwise it is where this tab last left it
  // on this diagram, so Back restores the selected point (Motion Guide, "Explore STEM").
  const startAt =
    doc.id === FILM_DOC_ID && handover?.docId === FILM_DOC_ID
      ? handover.at
      : readPoint(doc.id);
  const [lesson, setLesson] = useState<{
    title: string;
    id: string;
    forDoc: string;
  } | null>(null);

  // A matching lesson for this diagram, if the curriculum has one (PAGES.md, "Matching practice").
  const title = doc.meta.title;
  useEffect(() => {
    if (waiting) return;
    let live = true;
    void fetch(`/api/curriculum?q=${encodeURIComponent(title)}`)
      .then((r) =>
        r.ok
          ? (r.json() as Promise<{ matches?: { id: string; title: string }[] }>)
          : null,
      )
      .then((body) => {
        const m = body?.matches?.[0];
        if (live)
          setLesson(m ? { title: m.title, id: m.id, forDoc: title } : null);
      })
      .catch(() => live && setLesson(null));
    return () => {
      live = false;
    };
  }, [title, waiting]);
  const matching = lesson?.forDoc === title ? lesson : null;

  function choose(next: string) {
    const c = choices.find((x) => x.doc.id === next);
    if (!c) return;
    // The URL keeps the choice, so Back and a reload return to it. The new diagram is said once.
    router.replace(`/explore${c.query}`, { scroll: false });
    setAnnounce(`Showing ${spokenTitle(c.doc.meta.title)}.`);
  }

  const report = verifyTactileDoc(doc);
  const teacher = doc.meta.verification.status === "teacher_verified";
  const source = sourceFor(doc, choice.loadedFrom);
  // A photo result or a library diagram may be private: neither is offered as a public embed.
  const embed: EmbedSource | null = choice.loadedFrom
    ? null
    : choice.query.startsWith("?preset=")
      ? { preset: doc.id }
      : { doc };
  const editSource =
    choice.loadedFrom?.kind === "job"
      ? { href: "/photo", label: "Edit source (Photo)" }
      : doc.meta.source.kind === "equation" && choice.category === YOURS.id
        ? { href: "/equation", label: "Edit source (Equation)" }
        : null;

  return (
    <main id="main" className={s.main}>
      <p className={s.eyebrow}>{PAGES.explore.title}</p>
      {!waiting && (
        <form
          className={s.chooser}
          onSubmit={(e) => e.preventDefault()}
          aria-label="Choose a diagram"
        >
          <label>
            Category
            <select
              value={choice.category}
              onChange={(e) => {
                const first = choices.find(
                  (c) => c.category === e.target.value,
                );
                if (first) choose(first.doc.id);
              }}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Diagram
            <select value={doc.id} onChange={(e) => choose(e.target.value)}>
              {inCategory.map((c) => (
                <option key={c.doc.id} value={c.doc.id}>
                  {printMath(c.doc.meta.title)}
                  {c.doc.id === FILM_DOC_ID ? " (from the film)" : ""}
                </option>
              ))}
            </select>
          </label>
        </form>
      )}
      <RequestStatus state={loading} />

      <h1 className={s.title}>
        {waiting ? PAGES.explore.title : <MathText text={doc.meta.title} />}
      </h1>
      <p className="sr-only" role="status">
        {announce}
      </p>
      {!waiting && (
        <>
          {doc.narration?.summary && (
            <p className={s.summary}>{doc.narration.summary}</p>
          )}
          <p className={s.trust}>
            {teacher ? (
              <span className="confirmed">
                <Icon name="check" />
                {CHECK_WORDS.teacher_verified}
              </span>
            ) : (
              <span>
                {CHECK_WORDS.ai_verified}: {report.summary.pass} passed
                {report.summary.warn
                  ? `, ${report.summary.warn} to review`
                  : ""}
                {report.summary.fail ? `, ${report.summary.fail} failed` : ""}.
              </span>
            )}
            {doc.meta.confidence !== "high" && (
              <span>
                {doc.meta.confidence === "medium"
                  ? "Confidence medium: a teacher should glance at it."
                  : "Confidence low: a teacher must review it before a student relies on it."}
              </span>
            )}
            <a href="#report">Verification report</a>
            {editSource && (
              <Link href={editSource.href}>{editSource.label}</Link>
            )}
          </p>
          <a className={s.jump} href="#lab-instrument">
            Skip to the controls
          </a>

          <DiagramLab
            key={doc.id}
            doc={doc}
            source={source}
            embed={embed}
            startAt={startAt}
            onPoint={(at) => keepPoint(doc.id, at)}
            caution={choice?.caution}
          />

          <Report
            checks={report.checks}
            meaning={
              teacher
                ? "A teacher has checked this diagram."
                : "No teacher has checked this diagram yet. These checks ran in your browser."
            }
          />

          <nav className={s.next} aria-label="Next">
            <Link href="/challenge">Play the listening game</Link>
            {matching ? (
              <Link href={`/learn/${matching.id}`}>
                Practise: <MathText text={matching.title} />
              </Link>
            ) : (
              <Link href="/learn">Practise in a lesson</Link>
            )}
          </nav>
        </>
      )}
    </main>
  );
}
