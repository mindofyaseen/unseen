"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { KEPT_DAYS, keptFor } from "@/app/(site)/privacy/retention";
import { focusSoon } from "@/components/ui/focus";
import { PAGES } from "@/components/page/pages";
import { BudgetNotice } from "@/components/make/BudgetNotice";
import { errorWords, isBudget, needsPicture } from "@/components/make/errors";
import { JobReview } from "@/components/make/JobReview";
import { STAGE_WORDS, convert, type Job } from "@/components/make/pipeline";
import { SourcePicker, useSource } from "@/components/make/SourcePicker";
import { useSpeaker } from "@/components/learn/useSpeaker";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import s from "@/components/page/paper.module.css";
import m from "@/components/make/make.module.css";

const TIP =
  "Lay the page flat in good light, fill the frame with the graph and keep the axis labels in view.";

/**
 * Photo to tactile (design plan, "05 Photo"; F05, F07). Upload or take a photo, an optional hint and
 * one sentence on what will be sent, then Convert, which names only the real stages. The result is
 * the shared review: the comparison in words, source and reconstruction side by side, confidence,
 * checks and mismatches, then Open in Explore. A spent budget offers Equation and Library.
 */
export function PhotoClient() {
  const { regions, say } = useSpeaker();
  const [source, choose] = useSource();
  const [hint, setHint] = useState("");
  const [state, setState] = useState<RequestState>(IDLE);
  const [budget, setBudget] = useState<string | null>(null);
  const [job, setJob] = useState<{ job: Job; url: string } | null>(null);
  const hintField = useRef<HTMLInputElement>(null);

  async function run() {
    if (!source) return;
    setBudget(null);
    setJob(null);
    try {
      const done = await convert(source.file, hint, (stage) => {
        setState({ kind: "pending", label: STAGE_WORDS[stage] });
        say(STAGE_WORDS[stage]);
      });
      setJob({ job: done, url: source.url });
      setState({
        kind: "done",
        label: "Ready",
        detail: "Check the review below before you rely on it.",
      });
      say("The diagram is ready. Check the review before you rely on it.");
      focusSoon(() => document.getElementById("photo-result-h"));
    } catch (error) {
      const words = errorWords(error);
      if (isBudget(error)) {
        setState(IDLE);
        setBudget(words);
      } else
        setState({
          kind: "error",
          message: words,
          fix: needsPicture(error)
            ? { href: "#source-replace", label: "Choose another photo" }
            : { href: "#photo-hint", label: "Edit the hint" },
        });
      say(words);
    }
  }

  const busy = state.kind === "pending";
  return (
    <main id="main" className={s.main}>
      {regions}
      <p className={s.eyebrow}>{PAGES.equation.title}</p>
      <h1 className={s.title}>{PAGES.photo.title}</h1>
      <p className={s.lede}>
        Photograph a graph or a circuit in a textbook. Unseen rebuilds it as a
        diagram you can hear, and shows you what it got right.
      </p>

      <section className={m.compose} aria-label="Your photo">
        <SourcePicker
          what="photo"
          tip={TIP}
          source={source}
          onChoose={choose}
          disabled={busy}
          say={say}
        />
        <label className={s.field}>
          Hint (optional)
          <input
            id="photo-hint"
            ref={hintField}
            value={hint}
            onChange={(e) => setHint(e.target.value)}
            maxLength={500}
            placeholder="Grade 9 physics, page 42: a speed time graph"
          />
        </label>
        <p className={s.muted}>
          Convert sends the photo, made smaller, and your hint to Unseen&apos;s
          server, where an AI model reads it. Nothing else is sent. The photo is
          deleted after {keptFor(KEPT_DAYS.picture)}.{" "}
          <Link href="/privacy#how-long">How the data is kept</Link>
        </p>
        <p className={s.row}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void run()}
            disabled={!source || busy}
          >
            {busy && state.kind === "pending" ? state.label : "Convert"}
          </button>
          {!source && <span className={s.muted}>Choose a photo first.</span>}
        </p>
        <RequestStatus state={state} />
        {budget && <BudgetNotice message={budget} />}
      </section>

      {job && (
        <JobReview
          key={job.job.id}
          job={job.job}
          sourceUrl={job.url}
          sourceLabel="photo"
          headingId="photo-result-h"
          onEditHint={() => hintField.current?.focus()}
          onReplace={() => document.getElementById("source-upload")?.click()}
        />
      )}
    </main>
  );
}
