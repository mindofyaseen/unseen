"use client";

import { MathText } from "@/components/ui/MathText";
import Link from "next/link";
import { parseTactileDoc } from "@unseen/tactile-schema";
import { Figure } from "@/components/lab/Figure";
import { Report } from "@/components/lab/Report";
import type { Job } from "./pipeline";
import { CONFIDENCE_MEANING, comparison } from "./review";
import s from "@/components/page/paper.module.css";
import m from "./make.module.css";

/**
 * The review of a converted picture (design plan, "Check before use"), the same on Photo and for
 * each figure on a page lesson: the comparison in words first, then the source and the
 * reconstruction on one baseline (stacked on a phone) with one light sweep over the source while the
 * line is drawn, then confidence and its meaning, each check and the second model's mismatches.
 * Machine confidence is kept apart from a teacher's check. Open and hear carries the review.
 */
export function JobReview({
  job,
  sourceUrl,
  sourceLabel,
  headingId,
  onEditHint,
  onReplace,
  back,
}: {
  job: Job;
  sourceUrl: string | null;
  sourceLabel: string;
  headingId: string;
  onEditHint?: () => void;
  onReplace?: () => void;
  back?: React.ReactNode;
}) {
  const parsed = parseTactileDoc(job.doc);
  if (!parsed.ok) {
    return (
      <p className={m.staleNote} role="status">
        The reconstruction could not be read. Replace the {sourceLabel} or edit
        the hint, then convert again.
      </p>
    );
  }
  const doc = parsed.doc;
  const words = comparison(job, doc.meta.title);
  return (
    <section className={`${s.section} ${m.review}`} aria-labelledby={headingId}>
      <h2 id={headingId} tabIndex={-1} className={s.h2}>
        <MathText text={doc.meta.title} />
      </h2>
      <p className={s.lede}>{words}</p>
      {doc.narration?.summary && <p>{doc.narration.summary}</p>}
      <div className={m.pair}>
        <figure className={m.side}>
          <figcaption className={s.eyebrow}>Source</figcaption>
          {sourceUrl ? (
            <div className={m.source}>
              {/* The user's own picture, shown back to them; it is never sent anywhere else. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={sourceUrl} alt={`Your ${sourceLabel}`} />
            </div>
          ) : (
            <p className={s.muted}>
              The source is not on this device any more.
            </p>
          )}
        </figure>
        <figure className={m.side}>
          <figcaption className={s.eyebrow}>Reconstructed diagram</figcaption>
          <Figure doc={doc} className={m.reconstructed} />
        </figure>
      </div>
      <p className={s.muted}>
        The two pictures are not matched point by point, so compare them by
        their labels and shapes.
      </p>
      <p>
        <strong>
          {job.confidence
            ? CONFIDENCE_MEANING[job.confidence]
            : "No confidence was given."}
        </strong>{" "}
        This is the machine&apos;s own check, not a teacher&apos;s.
      </p>
      {job.crosscheck && job.crosscheck.mismatches.length > 0 && (
        <ul
          className={m.mismatches}
          aria-label="Where the second model disagreed"
        >
          {job.crosscheck.mismatches.map((x, i) => (
            <li key={i}>
              {x.question} Expected {x.expected}; the second model saw {x.got}.
            </li>
          ))}
        </ul>
      )}
      <p className={s.row}>
        <Link
          href={`/explore?job=${encodeURIComponent(job.id)}`}
          className="btn btn-primary"
        >
          Open and hear
        </Link>
        {onEditHint && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onEditHint}
          >
            Edit hint
          </button>
        )}
        {onReplace && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onReplace}
          >
            Replace {sourceLabel}
          </button>
        )}
        {back}
      </p>
      <Report
        checks={job.report?.checks ?? []}
        meaning="Checked automatically by the math and a second AI model. No teacher has checked it yet."
        id={`${headingId}-report`}
        title="Checks"
      />
    </section>
  );
}
