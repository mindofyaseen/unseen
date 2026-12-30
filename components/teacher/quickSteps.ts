/**
 * The "Start in five minutes" guide on the teacher page, as plain data so it can be tested without a
 * browser. Each step names the teacher section it opens. Done is only claimed for what this page can
 * see: a homework in the list, text copied in this visit, a live class open in this tab.
 */

export type StepId = "sign_in" | "library" | "homework" | "share" | "live";

/** The teacher section a step opens, or "sign_in" for the sign-in form shown before the sections. */
export type StepTarget = "sign_in" | "library" | "homework" | "live";

export type QuickData = {
  /** False before sign-in, or while the teacher profile is not saved yet. */
  signedIn: boolean;
  /** How many homework assignments the teacher has. */
  homework: number;
  /** True once the share text was copied in this visit. */
  copied: boolean;
  /** True while a live class is open in this tab. */
  liveOpen: boolean;
};

export type QuickStep = {
  id: StepId;
  title: string;
  target: StepTarget;
  done: boolean;
  why: string;
};

export function quickSteps(data: QuickData): QuickStep[] {
  if (!data.signedIn)
    return [
      {
        id: "sign_in",
        title: "Sign in",
        target: "sign_in",
        done: false,
        why: "Sign in and save your teacher profile first. The four steps open after that.",
      },
    ];
  const hasHomework = data.homework > 0;
  return [
    {
      id: "library",
      title: "Pick a lesson diagram",
      target: "library",
      done: hasHomework,
      why: "Use a ready diagram or make your own. Done once a diagram is set as homework.",
    },
    {
      id: "homework",
      title: "Set it as homework",
      target: "homework",
      done: hasHomework,
      why: "Done when you have at least one homework.",
    },
    {
      id: "share",
      title: "Share the code",
      target: "homework",
      done: hasHomework && data.copied,
      why: "Done when you have a homework and copied the text in this visit. Unseen cannot see whether you sent it.",
    },
    {
      id: "live",
      title: "Open a live class",
      target: "live",
      done: data.liveOpen,
      why: "Done while a live class is open on this page.",
    },
  ];
}

/** The first step not done yet, or null when all are done. */
export const nextStep = (steps: QuickStep[]): QuickStep | null =>
  steps.find((step) => !step.done) ?? null;

/** The words for the polite live region, such as "2 of 4 done. Next: Share the code." */
export function progressWords(steps: QuickStep[]): string {
  const done = steps.filter((step) => step.done).length;
  const next = nextStep(steps);
  const head = `${done} of ${steps.length} done.`;
  return next
    ? `${head} Next: ${next.title}.`
    : `${head} You are ready to teach.`;
}

/** The text a teacher pastes into a chat, such as WhatsApp. */
export const shareText = (code: string, site: string) =>
  `Homework code ${code}. Open ${site}/homework and type the code.`;

export const HIDDEN_KEY = "unseen.teacher.guide.hidden";
