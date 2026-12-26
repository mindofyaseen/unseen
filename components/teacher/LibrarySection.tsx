"use client";

import { MathText } from "@/components/ui/MathText";
import { CHECK_WORDS } from "@/components/lab/checks";
import { printMath, spokenTitle } from "@/components/lab/format";
import { named } from "@/components/ui/named";
import Link from "next/link";
import { useState } from "react";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { friendlyError } from "@/lib/backend";
import { Confirm } from "@/components/ui/Confirm";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { comparison, CONFIDENCE_MEANING } from "@/components/make/review";
import type { Job } from "@/components/make/pipeline";
import { DiagramPicker } from "./DiagramPicker";
import { LIBRARY_EVENT, PRESETS, docOf, type DiagramRow } from "./library";
import type { useAccount } from "./useAccount";
import s from "@/components/page/paper.module.css";
import t from "./teacher.module.css";

/**
 * My library (design plan, "Teacher / account and library"): Add example and Add photo result, then
 * each diagram with its source, check status and visibility, Open and its next action. Checking,
 * publishing and removing are separate results: Publish previews the audience first, Remove names
 * what happens to work that uses it. Refresh sits by the heading.
 */
export function LibrarySection({
  account,
  rows,
  reload,
}: {
  account: ReturnType<typeof useAccount>;
  rows: DiagramRow[] | null;
  reload: () => Promise<void>;
}) {
  const [example, setExample] = useState(`preset:${PRESETS[0]!.doc.id}`);
  const [jobId, setJobId] = useState("");
  const [found, setFound] = useState<{ job: Job; doc: TactileDoc } | null>(
    null,
  );
  const [state, setState] = useState<RequestState>(IDLE);
  const [ask, setAsk] = useState<{
    kind: "publish" | "remove";
    row: DiagramRow;
  } | null>(null);
  const [asking, setAsking] = useState<RequestState>(IDLE);

  const changed = async (done: RequestState) => {
    setState(done);
    await reload();
    dispatchEvent(new Event(LIBRARY_EVENT));
  };

  async function add(
    doc: TactileDoc,
    verification: DiagramRow["verification"],
  ) {
    const c = account.client();
    if (!c) return;
    setState({ kind: "pending", label: `Adding ${printMath(doc.meta.title)}` });
    const { error } = await c.from("diagrams").insert({
      title: doc.meta.title,
      subject: doc.meta.subject,
      summary: doc.narration?.summary?.slice(0, 500) ?? null,
      doc,
      verification,
    });
    if (error)
      return setState({ kind: "error", message: friendlyError(error) });
    setFound(null);
    setJobId("");
    await changed({
      kind: "done",
      label: "Added",
      detail: `${printMath(doc.meta.title)} is in your library as a private draft.`,
    });
  }

  async function lookUp(e: React.FormEvent) {
    e.preventDefault();
    setState({ kind: "pending", label: "Finding the photo result" });
    const job = (await fetch(`/api/ai/jobs/${encodeURIComponent(jobId.trim())}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)) as Job | null;
    const parsed = parseTactileDoc(job?.doc);
    if (!job || !parsed.ok)
      return setState({
        kind: "error",
        message:
          "No finished photo result has that id. Copy it from the address of the photo review.",
        fix: { href: "#lib-job", label: "Check the id" },
      });
    setFound({ job, doc: parsed.doc });
    setState(IDLE);
  }

  async function update(
    row: DiagramRow,
    patch: Partial<Pick<DiagramRow, "status" | "verification">>,
    done: RequestState,
  ) {
    const c = account.client();
    if (!c) return false;
    const { error } = await c
      .from("diagrams")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", row.id);
    if (error) {
      setState({
        kind: "error",
        message: `${friendlyError(error)} ${printMath(row.title)} is unchanged.`,
      });
      return false;
    }
    await changed(done);
    return true;
  }

  async function confirmAsk() {
    if (!ask) return;
    setAsking({
      kind: "pending",
      label: ask.kind === "publish" ? "Publishing" : "Removing",
    });
    if (ask.kind === "publish") {
      if (
        await update(
          ask.row,
          { status: "published" },
          {
            kind: "done",
            label: "Published",
            detail: `${printMath(ask.row.title)} is in the Library.`,
          },
        )
      )
        setAsk(null);
      else
        setAsking({
          kind: "error",
          message: "It was not published. Nothing changed.",
        });
      return;
    }
    const c = account.client();
    const { error } = (await c
      ?.from("diagrams")
      .delete()
      .eq("id", ask.row.id)) ?? { error: { message: "unavailable" } };
    if (error)
      return setAsking({
        kind: "error",
        message: "It was not removed. Nothing changed.",
      });
    setAsk(null);
    await changed({ kind: "done", label: "Removed", detail: ask.row.title });
  }

  return (
    <div className={t.stack}>
      <div className={t.head}>
        <h2 className={s.h2}>My library</h2>
        <button
          type="button"
          className="btn-link"
          onClick={() => void reload()}
        >
          Refresh
        </button>
      </div>
      <p className={s.muted}>
        Add a diagram, explore it to check every key point, mark it checked,
        then publish it to the <Link href="/library">Library</Link> if you want
        others to find it.
      </p>
      <div className={t.form}>
        <DiagramPicker
          id="lib-example"
          value={example}
          onChange={setExample}
          library={null}
          label="Example"
        />
        <p className={s.row}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void add(docOf(example, null)!, "draft")}
          >
            Add example to my library
          </button>
        </p>
      </div>
      <form className={t.form} onSubmit={(e) => void lookUp(e)}>
        <label className={s.field}>
          Photo result id
          <input
            id="lib-job"
            value={jobId}
            onChange={(e) => setJobId(e.target.value)}
            required
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <p className={s.row}>
          <button type="submit" className="btn btn-secondary">
            Add photo result
          </button>
        </p>
      </form>
      {found && (
        <div className={t.card}>
          <p>
            <strong>
              <MathText text={found.doc.meta.title} />
            </strong>
            . {comparison(found.job, found.doc.meta.title)}
          </p>
          <p className={s.muted}>
            {found.job.confidence
              ? CONFIDENCE_MEANING[found.job.confidence]
              : "No confidence was given."}
          </p>
          {(found.job.report?.checks ?? [])
            .filter((c) => c.status !== "pass")
            .map((c, i) => (
              <p key={i} className={s.muted}>
                {c.status === "fail" ? "Failed" : "To review"}: {c.message}
              </p>
            ))}
          <p className={s.row}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                void add(
                  found.doc,
                  found.job.confidence === "high" ? "ai_verified" : "draft",
                )
              }
            >
              Add to my library
            </button>
            <button
              type="button"
              className="btn-link"
              onClick={() => setFound(null)}
            >
              Not now
            </button>
          </p>
        </div>
      )}
      <RequestStatus state={state} />

      {rows === null ? (
        <p className={s.muted}>Loading your library.</p>
      ) : rows.length === 0 ? (
        <p className={s.muted}>
          Your library is empty. Add an example to start.
        </p>
      ) : (
        <ul className={t.list}>
          {rows.map((r) => (
            <li key={r.id} className={t.item}>
              <p className={s.rowTitle}>
                <MathText text={r.title} />
              </p>
              <p className={s.rowMeta}>
                <span>{r.subject}</span>
                <span>{CHECK_WORDS[r.verification]}</span>
                <span>
                  {r.status === "published"
                    ? "Published in the Library"
                    : "Private"}
                </span>
              </p>
              <p className={s.row}>
                <Link
                  href={`/explore?diagram=${r.id}`}
                  className="btn btn-secondary"
                  {...named("Open", spokenTitle(r.title))}
                />
                {r.verification !== "teacher_verified" ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() =>
                      void update(
                        r,
                        { verification: "teacher_verified" },
                        {
                          kind: "done",
                          label: "Checked",
                          detail: `${printMath(r.title)} is marked as checked by you.`,
                        },
                      )
                    }
                  >
                    Mark as checked
                  </button>
                ) : r.status === "published" ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() =>
                      void update(
                        r,
                        { status: "draft" },
                        {
                          kind: "done",
                          label: "Private again",
                          detail: `${printMath(r.title)} is no longer in the Library.`,
                        },
                      )
                    }
                  >
                    Make private again
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => (
                      setAsking(IDLE),
                      setAsk({ kind: "publish", row: r })
                    )}
                  >
                    Publish
                  </button>
                )}
              </p>
              <p className={t.manage}>
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => (
                    setAsking(IDLE),
                    setAsk({ kind: "remove", row: r })
                  )}
                >
                  Remove <MathText text={r.title} />
                </button>
              </p>
            </li>
          ))}
        </ul>
      )}

      <Confirm
        open={!!ask}
        title={
          ask
            ? ask.kind === "publish"
              ? `Publish ${printMath(ask.row.title)}?`
              : `Remove ${printMath(ask.row.title)}?`
            : ""
        }
        keepLabel={ask?.kind === "publish" ? "Not now" : "Keep it"}
        confirmLabel={ask?.kind === "publish" ? "Yes, publish" : "Yes, remove"}
        state={asking}
        onKeep={() => setAsk(null)}
        onConfirm={() => void confirmAsk()}
      >
        {ask?.kind === "publish" ? (
          <p>
            Anyone can find it in the diagram library and hear it. Your name is
            not shown. You can make it private again at any time.
          </p>
        ) : (
          <p>
            It leaves your library for good, and links to it stop opening.
            Homework you already sent keeps its own copy of the diagram.
          </p>
        )}
      </Confirm>
    </div>
  );
}
