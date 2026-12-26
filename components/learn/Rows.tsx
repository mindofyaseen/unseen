import { spokenTitle } from "@/components/lab/format";
import { MathText } from "@/components/ui/MathText";
import { named } from "@/components/ui/named";
import Link from "next/link";
import type { Stage } from "@unseen/curriculum/mastery";
import s from "@/components/page/paper.module.css";

export const STAGE_TEXT: Record<Stage, string> = {
  new: "Not started",
  studied: "Studied",
  practising: "Practising",
  mastered: "Mastered",
};
const stageOf = (stage: string): Stage =>
  stage in STAGE_TEXT ? (stage as Stage) : "new";

/** The stage in words with its small circle (empty, half, full): the words always come with it. */
export function StageMark({ stage }: { stage: string }) {
  const st = stageOf(stage);
  return (
    <span className={s.stage}>
      <span className={s.circle} data-stage={st} aria-hidden="true" />
      {STAGE_TEXT[st]}
    </span>
  );
}

/**
 * A topic row, the same in Learn and in a study class (Design Plan, "Visual alignment"): the title,
 * the stage in words, one detail and one action that follows the real stage.
 */
export function TopicRow({
  id,
  title,
  stage,
  detail,
}: {
  id: string;
  title: string;
  stage: string;
  detail: string;
}) {
  const st = stageOf(stage);
  const action =
    st === "new" ? "Start" : st === "mastered" ? "Review" : "Continue";
  return (
    <li className={`${s.rowItem} ${s.whole}`}>
      <div>
        <p className={s.rowTitle}>
          <MathText text={title} />
        </p>
        <p className={s.rowMeta}>
          <StageMark stage={st} />
          <span>{detail}</span>
        </p>
      </div>
      <Link
        href={`/learn/${id}`}
        className="btn btn-secondary"
        {...named(action, spokenTitle(title))}
      />
    </li>
  );
}

/** A test in the student's class, as `GET /api/study/tests` returns it. */
export interface StudentTest {
  id: string;
  title: string;
  practiceIds: string[];
  minutes: number;
  extraPct: number;
  totalMinutes: number;
  status: "ready" | "in_progress" | "done" | "closed";
  deadline: string | null;
  msLeft: number | null;
}

export const TEST_STATUS: Record<StudentTest["status"], string> = {
  ready: "Ready to start",
  in_progress: "In progress",
  done: "Handed in",
  closed: "Closed",
};
const TEST_ACTION: Partial<Record<StudentTest["status"], string>> = {
  ready: "Start",
  in_progress: "Continue",
  done: "View summary",
};

export const testTime = (
  t: Pick<StudentTest, "minutes" | "extraPct" | "totalMinutes">,
) =>
  t.extraPct > 0
    ? `${t.minutes} minutes plus ${t.extraPct} percent extra time: ${t.totalMinutes} minutes in all`
    : `${t.minutes} minutes`;

/**
 * A test row: the title, task count and time; its status in words at the far edge on a wide screen
 * and under the title on a phone; and the one action the server allows.
 */
export function TestRow({ test }: { test: StudentTest }) {
  const action = TEST_ACTION[test.status];
  const n = test.practiceIds.length;
  return (
    <li className={`${s.rowItem} ${s.testRow} ${action ? s.whole : ""}`.trim()}>
      <div>
        <p className={s.rowTitle}>{test.title}</p>
        <p className={s.rowMeta}>
          <span>
            {n} task{n === 1 ? "" : "s"}, {testTime(test)}
          </span>
        </p>
      </div>
      <p className={s.testStatus}>{TEST_STATUS[test.status]}</p>
      {action ? (
        <Link
          href={`/learn/class/test/${test.id}`}
          className={
            test.status === "done" ? "btn btn-secondary" : "btn btn-primary"
          }
          {...named(action, test.title)}
        />
      ) : (
        <span />
      )}
    </li>
  );
}
