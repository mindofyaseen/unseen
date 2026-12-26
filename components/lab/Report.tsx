import { Icon } from "@/components/ui/Icon";
import s from "./report.module.css";

/** One check, as the engine's `verifyTactileDoc` and a photo job's report both give it. */
export interface Check {
  id: string;
  status: "pass" | "warn" | "fail";
  message: string;
}

const STATE: Record<Check["status"], string> = {
  pass: "Passed",
  warn: "To review",
  fail: "Failed",
};

/**
 * The verification report, the same on Explore, Equation and a photo review: who checked it, then
 * each check in words. Folded unless something failed, so a failure is never hidden behind a click.
 */
export function Report({
  checks,
  meaning,
  id = "report",
  title = "Verification report",
}: {
  checks: readonly Check[];
  meaning: string;
  id?: string;
  title?: string;
}) {
  const failed = checks.some((c) => c.status === "fail");
  return (
    <section
      id={id}
      className={s.report}
      aria-labelledby={`${id}-h`}
      tabIndex={-1}
    >
      <details open={failed || undefined}>
        <summary>
          <h2 id={`${id}-h`} className={s.title}>
            {title}
          </h2>
          <Icon name="fold" />
        </summary>
        <p className={s.meaning}>{meaning}</p>
        <ul className={s.checks}>
          {checks.map((c, i) => (
            <li key={`${i}-${c.id}`} data-status={c.status}>
              <span className={s.state}>{STATE[c.status]}</span>
              <span>{c.message}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
