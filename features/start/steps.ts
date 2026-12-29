/** The guided first run: five steps, a pure step machine and the words that go with it. */

export const STEPS = [
  { id: "welcome", title: "Welcome" },
  { id: "headphones", title: "Headphones" },
  { id: "graph", title: "Your first graph" },
  { id: "story", title: "A cloud story" },
  { id: "next", title: "Where next" },
] as const;

export type StepId = (typeof STEPS)[number]["id"];

export interface StartState {
  /** The step on screen, 0 to 4. */
  index: number;
  /** True once the last step is passed: the page shows the done view. */
  done: boolean;
}

export type StartAction = { type: "next" } | { type: "back" } | { type: "skip" } | { type: "restart" };

export const DONE_KEY = "unseen.start.done";

export const freshStart = (): StartState => ({ index: 0, done: false });

/** Next and skip move on one step (skip simply moves on without the step's task); past the last step the run is done. */
export function stepReducer(state: StartState, action: StartAction): StartState {
  switch (action.type) {
    case "next":
    case "skip":
      if (state.done) return state;
      return state.index >= STEPS.length - 1 ? { index: state.index, done: true } : { index: state.index + 1, done: false };
    case "back":
      return state.done ? { index: STEPS.length - 1, done: false } : { index: Math.max(0, state.index - 1), done: false };
    case "restart":
      return freshStart();
  }
}

export const progressLabel = (index: number): string => `Step ${index + 1} of ${STEPS.length}`;

/** What the live region says when a step opens. */
export const stepAnnouncement = (index: number): string => `${progressLabel(index)}: ${STEPS[index]!.title}.`;

export const headphoneAnswer = (heardLeftThenRight: boolean): string =>
  heardLeftThenRight
    ? "Good. Left and right are the right way round."
    : "Try swapping the two sides of your headphones, or use speakers. Sound still works without stereo: pitch and the spoken words carry the meaning.";

export const WHERE_NEXT = [
  { href: "/learn", label: "Lessons" },
  { href: "/v2/reader", label: "Document reader" },
  { href: "/v2/cloud", label: "Cloud playground" },
  { href: "/join", label: "Join a class" },
] as const;

export const TEACHER_LINK = { href: "/teacher", label: "I am a teacher" } as const;
