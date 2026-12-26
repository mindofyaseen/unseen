import type { VoiceAction } from "./voicecommands";

/**
 * The personal assistant's tool list (ADR-028). One place that names everything a student can ask
 * for by voice or text, and which existing feature does it. The assistant adds no new features:
 * every tool runs through an action the app already has, so the whitelist in `voicecommands.ts`
 * stays the only list of things a phrase can make the app do.
 *
 * To add a feature to the assistant, add one tool here (and its action), never a new screen.
 */

export type AssistantToolId =
  | "open_photo"
  | "open_equation"
  | "open_library"
  | "explore"
  | "ask_diagram"
  | "study"
  | "homework"
  | "join_class"
  | "settings"
  | "build"
  | "help";

export interface AssistantTool {
  id: AssistantToolId;
  /** What the student might say. Used in the help text and in the test set. */
  examples: string[];
  /** The existing feature that does the work. */
  feature: string;
  /** The action kinds this tool runs. */
  actions: VoiceAction["kind"][];
}

export const ASSISTANT_TOOLS: readonly AssistantTool[] = [
  { id: "open_photo", examples: ["read this photo for me", "open the camera"], feature: "Photo to Tactile", actions: ["navigate"] },
  { id: "open_equation", examples: ["I want to hear an equation", "open the graph maker"], feature: "Equation to Tactile", actions: ["navigate"] },
  { id: "open_library", examples: ["find a circuit diagram", "open the library"], feature: "Open Tactile Library", actions: ["navigate"] },
  {
    id: "explore",
    examples: ["next point", "where am I", "a little left", "describe this"],
    feature: "Engine cursor and landmarks",
    actions: ["command", "start", "lock", "repeat", "stop", "playTour"],
  },
  { id: "ask_diagram", examples: ["what is the highest point", "where does the curve cross zero"], feature: "AI Tutor, grounded in the diagram", actions: ["askTutor"] },
  { id: "study", examples: ["teach me hyperbolas", "study grade 11 capacitors", "continue where I left off"], feature: "Curriculum lessons and practice", actions: ["openTopic"] },
  { id: "homework", examples: ["what homework do I have", "open my homework"], feature: "Solve and Draw Back homework", actions: ["navigate"] },
  { id: "join_class", examples: ["join a class", "join my live class"], feature: "Live Classroom", actions: ["navigate"] },
  {
    id: "settings",
    examples: ["speak slower", "speak Urdu", "use a male voice", "lower the pitch", "mono", "play curves slower", "voice settings"],
    feature: "Voice catalog and styles, and the personal sound profile",
    actions: ["navigate", "setVoice", "setSound"],
  },
  {
    id: "build",
    examples: ["plot y equals x squared minus 4", "build a circuit with a 9 volt battery and 100 and 200 ohm resistors in parallel", "draw a triangle with sides 3, 4 and 5"],
    feature: "Draw by ear: exact diagrams built by the engine",
    actions: ["build"],
  },
  { id: "help", examples: ["what can you do", "help"], feature: "This list", actions: ["help"] },
];

/** Which tool an action belongs to, for the reply and the test set. */
export function toolForAction(action: VoiceAction): AssistantToolId {
  if (action.kind === "navigate") {
    const byRoute: Partial<Record<string, AssistantToolId>> = {
      photo: "open_photo",
      equation: "open_equation",
      library: "open_library",
      homework: "homework",
      join: "join_class",
      voice: "settings",
    };
    return byRoute[action.route] ?? "explore";
  }
  if (action.kind === "askTutor") return "ask_diagram";
  if (action.kind === "openTopic") return "study";
  if (action.kind === "setVoice" || action.kind === "setSound") return "settings";
  if (action.kind === "help") return "help";
  if (action.kind === "build") return "build";
  return "explore";
}

/** Said when the student asks what the assistant can do. Plain, short, and spoken. */
export const ASSISTANT_HELP =
  "I am your Unseen assistant. Just tell me what you want. For example: read this photo for me, find a circuit diagram, teach me hyperbolas, what is the highest point, plot y equals x squared, draw a triangle with sides 3, 4 and 5, next point, where am I, what homework do I have, speak slower, lower the pitch, continue where I left off, or join a class.";

/** The assistant's own fixed replies (ADR-028). Their Urdu forms are in `urdureplies.ts`. */
export const ASSISTANT_LINES = {
  notUnderstood: "Sorry, I did not understand that. You can say help to hear what I can do.",
  noMemory: "I do not remember a lesson yet in this browser. Say teach me and a topic, for example teach me hyperbolas.",
  noDiagram: "I can answer that once a diagram is open. Say teach me and a topic, or open the library to find a diagram.",
  pickingUp: "Picking up where you left off.",
  noBudget: "I cannot answer questions right now, please try again later. Commands like next point still work.",
} as const;
