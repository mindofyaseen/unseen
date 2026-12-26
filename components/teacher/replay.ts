import type { HomeworkAction, HomeworkSession } from "@unseen/engine";

/** The wait before an action, in milliseconds: the student's own, with long pauses shortened. */
const WAIT = { least: 60, most: 1000 };

/**
 * Do a student's saved actions again, in their order and rhythm. The session does them as it did for
 * the student, so whoever listens to its explorer hears the same values, curve and mode. It goes on
 * while `going` says so, and resolves to false when it was stopped.
 */
export async function playActions(
  session: HomeworkSession,
  actions: readonly HomeworkAction[],
  going: () => boolean,
  wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
): Promise<boolean> {
  let before = 0;
  for (const action of actions) {
    await wait(Math.min(WAIT.most, Math.max(WAIT.least, action.t - before)));
    if (!going()) return false;
    before = action.t;
    session.apply(action);
  }
  return true;
}
