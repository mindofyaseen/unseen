/** The guided demo for judges: six stops, a pure step machine and the words that go with it. */

export const STOPS = [
  { id: "lights-out", title: "Lights out" },
  { id: "reader", title: "A document by ear" },
  { id: "math", title: "Math working" },
  { id: "breathe", title: "Hear a cloud plan breathe" },
  { id: "drill", title: "Outage drill" },
  { id: "real", title: "What is real" },
] as const;

export type StopId = (typeof STOPS)[number]["id"];

export interface DemoState {
  /** The stop on screen, 0 to 5. */
  index: number;
  /** True once the last stop is passed: the page shows the done view. */
  done: boolean;
}

export type DemoAction = { type: "next" } | { type: "back" } | { type: "skip" } | { type: "restart" } | { type: "goto"; index: number };

export const DONE_KEY = "unseen.demo.done";
export const SCRATCHPAD_KEY = "unseen.demo.scratchpad";

export const freshDemo = (): DemoState => ({ index: 0, done: false });

/** Next and skip move on one stop; past the last stop the demo is done. Goto opens one stop from the done view. */
export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  switch (action.type) {
    case "next":
    case "skip":
      if (state.done) return state;
      return state.index >= STOPS.length - 1 ? { index: state.index, done: true } : { index: state.index + 1, done: false };
    case "back":
      return state.done ? { index: STOPS.length - 1, done: false } : { index: Math.max(0, state.index - 1), done: false };
    case "restart":
      return freshDemo();
    case "goto":
      return { index: Math.min(STOPS.length - 1, Math.max(0, Math.trunc(action.index))), done: false };
  }
}

export const progressLabel = (index: number): string => `Step ${index + 1} of ${STOPS.length}`;

/** What the live region says when a stop opens. */
export const stopAnnouncement = (index: number): string => `${progressLabel(index)}: ${STOPS[index]!.title}.`;

/** Said for stop 1: what a blind student does in Lights Out. */
export const LIGHTS_OUT_SUMMARY = [
  "The screen goes dark for two minutes and you work by ear and keyboard, the way a blind student does every day.",
  "You pick one task: find the lowest point of a curve by sound, build a small website in the cloud by voice or listen to a page being read.",
  "Unseen speaks every result, so nothing on the screen is needed.",
] as const;

/** The three steps the math stop adds for you. */
export const MATH_STEPS = ["2x + 4 = 10", "2x = 6", "x = 3"] as const;

/** Stop 4 ends with the Cloud studio: what to try there, in order, short enough to be said aloud. */
export const STUDIO_HREF = "/v2/cloud/studio";
export const STUDIO_LINES = [
  "Choose the mission called The school audio library. You hear its story and that one part is missing.",
  "Choose What is my plan? to hear every part. Students far from Lahore wait, because nothing keeps copies near them.",
  "In Find a part, type CloudFront and add it. Then link the student to CloudFront and CloudFront to the recorded lessons.",
  "Choose Why is this here? to hear what a part does in your plan.",
  "Choose Give me a hint. There are three hints and each one says a little more.",
  "The coach needs a connection. Building works offline, and so do the hints.",
] as const;

/** Stop 6: four honest lines. */
export const REAL_LINES = [
  "Everything you saw on this path runs in this browser. The drill here is a local simulation.",
  "The AI paths have limits. Reading the geometry of a diagram from a photo is still weak.",
  "No blind student has tested Unseen yet. That is the next step, with real classes.",
] as const;

export const REAL_LINKS = [
  { href: "/start", label: "Start here" },
  { href: "/v2/cloud", label: "Cloud playground" },
  { href: "/teacher", label: "For teachers" },
  { href: "/help", label: "Help" },
] as const;
