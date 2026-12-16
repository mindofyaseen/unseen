import type { Command, StepScale } from "./explorer";
import { isBuildSpec, parseBuild, type BuildSpec } from "./build";
import { SOUND_CHANGES, soundChange, type SoundChange } from "./soundprofile";
import { fromUrdu, urduTeachTopic } from "./urduvoice";

/**
 * Voice commands (ADR-022). Push to talk: the browser turns speech into text, and this grammar maps
 * the text to one action from a fixed list. Phrases the grammar does not know can go to
 * `POST /api/voice-intent`, which may only answer with an action from the same list.
 * The browser runs only these actions, so a phrase can never do more than a key press can.
 */

/** Pages a voice command can open. The id is what the model may choose; the href is fixed here. */
export const VOICE_ROUTES = [
  { id: "home", href: "/", label: "home", words: ["home", "start page", "main page", "front page"] },
  { id: "learn", href: "/learn", label: "Learn, the curriculum", words: ["learn", "learning", "curriculum", "lessons", "topics", "courses"] },
  { id: "myclass", href: "/learn/class", label: "my study class and tests", words: ["my class", "study class", "test", "tests", "exam", "exams"] },
  { id: "book", href: "/book", label: "Textbook to audio book", words: ["book", "audio book", "pdf", "whole book", "textbook pdf", "books"] },
  { id: "challenge", href: "/reference/challenge", label: "the Blindfold Challenge", words: ["challenge", "blindfold", "game"] },
  { id: "explore", href: "/reference/explore", label: "Explore STEM", words: ["explore", "explorer", "diagrams", "stem"] },
  { id: "photo", href: "/reference/photo", label: "Photo", words: ["photo", "picture", "camera", "image"] },
  { id: "page", href: "/reference/page-lesson", label: "Page to lesson", words: ["page", "pages", "page lesson", "page to lesson", "textbook", "textbook page", "whole page"] },
  { id: "equation", href: "/reference/equation", label: "Equation", words: ["equation", "equations", "formula", "graph maker"] },
  { id: "surface", href: "/reference/surface", label: "Surfaces", words: ["surface", "surfaces", "3d", "three d", "landscape"] },
  { id: "library", href: "/reference/library", label: "the Library", words: ["library", "search"] },
  { id: "teacher", href: "/reference/teacher", label: "Teacher", words: ["teacher", "teachers", "sign in", "log in"] },
  { id: "join", href: "/reference/join", label: "Join a class", words: ["join", "class", "live class", "classroom"] },
  { id: "homework", href: "/reference/homework", label: "Homework", words: ["homework", "assignment"] },
  { id: "voice", href: "/reference/voice", label: "Voice settings", words: ["voice", "voices", "voice settings", "narrator"] },
  { id: "impact", href: "/reference/impact", label: "the Impact Dashboard", words: ["impact", "dashboard", "statistics"] },
] as const;

export type RouteId = (typeof VOICE_ROUTES)[number]["id"];

/** The whitelist. Everything a voice command can do. */
export type VoiceAction =
  | { kind: "command"; command: Command }
  | { kind: "navigate"; route: RouteId }
  | { kind: "start" }
  | { kind: "lock" }
  | { kind: "repeat" }
  | { kind: "help" }
  | { kind: "stop" }
  | { kind: "playTour" }
  | { kind: "askTutor"; question: string }
  /** Open a curriculum lesson (F39). The id is checked against the curriculum before it is run. */
  | { kind: "openTopic"; topic: string; title: string }
  /** Change how the app speaks: slower, faster, normal speed, a male or a female voice. Kept in this browser. */
  | { kind: "setVoice"; change: VoiceChange }
  /** Draw by ear: build an exact diagram from a spoken description (`build.ts`). */
  | { kind: "build"; spec: BuildSpec }
  /** Personal sound profile: pitch, range, stereo or mono, curve speed (`soundprofile.ts`). */
  | { kind: "setSound"; change: SoundChange };

/** The voice changes a phrase can ask for. */
export const VOICE_CHANGES = ["slower", "faster", "normalSpeed", "male", "female", "urdu", "english", "hindi", "arabic", "spanish", "french"] as const;
export type VoiceChange = (typeof VOICE_CHANGES)[number];

/** Topic ids, as the curriculum writes them ("g11-math-hyperbola"). */
export const VOICE_TOPIC_ID = /^[a-z][a-z0-9-]{2,63}$/;

export interface VoiceOptions {
  /**
   * Find the curriculum lesson a phrase asks for ("grade 11 math hyperbola"). The app passes the
   * curriculum's matcher; the engine does not depend on the curriculum.
   */
  resolveTopic?: (phrase: string) => { id: string; title: string } | null;
}

/** Commands a voice action may carry: everything but setParam, which needs a slider id and value. */
export const VOICE_COMMAND_TYPES = ["move", "home", "end", "nextElement", "prevElement", "nextLandmark", "prevLandmark", "setMode", "toggleMode", "whereAmI", "describe"] as const;

export const VOICE_HELP =
  "You can say: left, right, a little left, a lot right, next point, previous point, next curve, start, end, where am I, describe, trace mode, free mode, walk mode, lock, repeat, stop, play the tour, open the challenge, open explore, start, study followed by a topic such as grade 11 hyperbola, speak slower, speak faster, speak Urdu, Hindi, Arabic, Spanish, French or English, use a male voice, use a female voice, lower the pitch, mono, play curves slower, or ask the tutor followed by your question.";

/** Lower case, no punctuation, no polite or wake words around the command. */
export function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(hey |ok |okay )?(unseen )?/, "")
    .replace(/^(please |can you |could you |i want to |lets |let us )+/, "")
    .replace(/( please| thanks| thank you)+$/, "")
    .trim();
}

const TOOL_WORDS = /\b(photo|picture|image|camera|scan|equation|formula|plot|library|diagram|homework|class|voice)s?\b/;
const QUESTION = /^(what|where|why|how|when|which|who|is|are|does|do|can|tell me|explain)\b/;

function routeFor(words: string): RouteId | null {
  const whole = words.replace(/ (page|screen|section)$/, "").trim();
  // "my class" is a route of its own, so the full phrase is tried before "the", "my" or "a" is dropped.
  for (const w of [whole, whole.replace(/^(the|my|a) /, "")])
    for (const r of VOICE_ROUTES) if (r.id === w || (r.words as readonly string[]).includes(w)) return r.id;
  return null;
}

function move(dx: number, scale: StepScale): VoiceAction {
  return { kind: "command", command: { type: "move", dx, scale } };
}

/** "speak slower", "slow down", "use a male voice", "normal speed". */
function voiceChange(t: string): VoiceChange | null {
  if (/^((speak|talk|read|go) )?(a (little|bit) )?(slower|more slowly)$|^slow (it )?down$|^(you are |youre )?(talking |speaking )?too fast$/.test(t)) return "slower";
  if (/^((speak|talk|read|go) )?(a (little|bit) )?(faster|more quickly|quicker)$|^speed (it )?up$|^(you are |youre )?(talking |speaking )?too slow(ly)?$/.test(t)) return "faster";
  if (/^((go )?back to |use |reset( the)? )?(the )?normal (speed|pace)$|^reset( the)? speed$/.test(t)) return "normalSpeed";
  const lang = /^((please )?(speak|talk|use|switch to|change to|in) )?(urdu|english|hindi|arabic|spanish|french)( please)?$|^(urdu|english|hindi) (mein|main|me) (bolo|bolain|boliye|baat karo)$/.exec(t);
  if (lang) return (lang[4] ?? lang[6]) as VoiceChange;
  if (/^(habla|hablame) (en )?espanol$|^en espanol( por favor)?$/.test(t)) return "spanish";
  if (/^(parle|parlez) (en )?francais$|^en francais( sil (te|vous) plait)?$/.test(t)) return "french";
  if (/^(takallam|tahaddath) (bil|bi al)?arabiya$/.test(t)) return "arabic";
  const g = /^((use|switch to|change to|change the voice to|give me|i want|i prefer) )?(a |the )?(male|man|mans|boy|female|woman|womans|girl|lady|ladys) voice$/.exec(t);
  if (g) return /^(male|man|mans|boy)$/.test(g[4]!) ? "male" : "female";
  return null;
}

/** Map a spoken phrase to an action, or null when the grammar does not know it. */
export function parseVoiceCommand(raw: string, options: VoiceOptions = {}): VoiceAction | null {
  // Urdu, in Urdu script or Roman Urdu, becomes the English phrase this grammar knows (ADR-059).
  // "قطع زائد پڑھاؤ": the topic stays in Urdu for the curriculum's Urdu search (ADR-063).
  const urduTopic = urduTeachTopic(raw);
  if (urduTopic) {
    const found = options.resolveTopic?.(urduTopic);
    if (found) return { kind: "openTopic", topic: found.id, title: found.title };
  }
  const english = fromUrdu(raw, normalizePhrase(raw));
  return parseEnglish(english ?? raw, options);
}

function parseEnglish(raw: string, options: VoiceOptions): VoiceAction | null {
  const t = normalizePhrase(raw);
  if (!t) return null;
  // "Plot y equals x squared", "build a circuit with a 9 volt battery and a 100 ohm resistor".
  const spec = parseBuild(raw);
  if (spec) return { kind: "build", spec };
  const cmd = (command: Command): VoiceAction => ({ kind: "command", command });
  const topic = (phrase: string): VoiceAction | null => {
    const found = options.resolveTopic?.(phrase);
    return found ? { kind: "openTopic", topic: found.id, title: found.title } : null;
  };

  // Asking the tutor keeps the rest of the phrase as the question.
  const ask = /^(ask( the)? tutor|tutor|ask)\b(.*)$/.exec(t);
  if (ask) {
    // From the raw phrase, so a question in Urdu script survives normalizing.
    const q = (/^\s*(ask( the)? tutor|tutor|ask)\b(.*)$/i.exec(raw)?.[3] ?? ask[3]!).trim().slice(0, 300);
    return q ? { kind: "askTutor", question: q } : null;
  }

  // "study grade 11 math hyperbola", "teach me about circuits", "lesson on heaps".
  const study = /^(study|learn( about)?|teach me( about)?|(a |the )?lesson (on|about)|open the lesson (on|about)|revise|practice|practise)\s+(.+)$/.exec(t);
  if (study) {
    const found = topic(study[7]!);
    if (found) return found;
  }

  const go = /^(open|go to|goto|take me to|show me|show|switch to)( the)? (.+)$/.exec(t);
  if (go) {
    const route = routeFor(go[3]!);
    if (route) return { kind: "navigate", route };
    const found = topic(go[3]!);
    if (found) return found;
  }

  // Movement: "left", "go right", "a little left", "a lot right", "move left a bit".
  const dir = /^(go |move |step )?(a (little|bit) |a lot |far )?(left|right)( a (little|bit)| a lot)?$/.exec(t);
  if (dir) {
    const fine = Boolean(dir[3] || dir[6]?.includes("little") || dir[6]?.includes("bit"));
    const coarse = Boolean(dir[2]?.startsWith("a lot") || dir[2]?.startsWith("far") || dir[5]?.includes("lot"));
    return move(dir[4] === "left" ? -1 : 1, fine ? "fine" : coarse ? "coarse" : "normal");
  }
  if (/^(go |move )?(up|higher)$/.test(t)) return cmd({ type: "move", dy: 1 });
  if (/^(go |move )?(down|lower)$/.test(t)) return cmd({ type: "move", dy: -1 });

  const exact: Record<string, VoiceAction> = {
    next: cmd({ type: "nextLandmark" }),
    previous: cmd({ type: "prevLandmark" }),
    back: cmd({ type: "prevLandmark" }),
    "where am i": cmd({ type: "whereAmI" }),
    "where am i now": cmd({ type: "whereAmI" }),
    describe: cmd({ type: "describe" }),
    "describe this": cmd({ type: "describe" }),
    "describe the diagram": cmd({ type: "describe" }),
    "what is this": cmd({ type: "describe" }),
    "what am i listening to": cmd({ type: "describe" }),
    "go to the start": cmd({ type: "home" }),
    "go to the beginning": cmd({ type: "home" }),
    beginning: cmd({ type: "home" }),
    "go to the end": cmd({ type: "end" }),
    end: cmd({ type: "end" }),
    "trace mode": cmd({ type: "setMode", mode: "trace" }),
    "free mode": cmd({ type: "setMode", mode: "free" }),
    "walk mode": cmd({ type: "setMode", mode: "walk" }),
    "switch mode": cmd({ type: "toggleMode" }),
    "change mode": cmd({ type: "toggleMode" }),
    lock: { kind: "lock" },
    "lock it": { kind: "lock" },
    "lock my guess": { kind: "lock" },
    "this one": { kind: "lock" },
    "its here": { kind: "lock" },
    "found it": { kind: "lock" },
    repeat: { kind: "repeat" },
    "say again": { kind: "repeat" },
    "say that again": { kind: "repeat" },
    "what did you say": { kind: "repeat" },
    help: { kind: "help" },
    "what can i say": { kind: "help" },
    commands: { kind: "help" },
    stop: { kind: "stop" },
    quiet: { kind: "stop" },
    "be quiet": { kind: "stop" },
    pause: { kind: "stop" },
    start: { kind: "start" },
    begin: { kind: "start" },
    "start exploring": { kind: "start" },
    "start the challenge": { kind: "start" },
    "start blindfolded": { kind: "start" },
    "play again": { kind: "start" },
    "play the tour": { kind: "playTour" },
    "play tour": { kind: "playTour" },
    "start the tour": { kind: "playTour" },
    "guided tour": { kind: "playTour" },
  };
  const hit = exact[t];
  if (hit) return hit;

  const voice = voiceChange(t);
  if (voice) return { kind: "setVoice", change: voice };
  const sound = soundChange(t);
  if (sound) return { kind: "setSound", change: sound };

  const point = /^(go to )?(the )?(next|previous|last) (key )?(point|landmark|one)$/.exec(t);
  if (point) return cmd({ type: point[3] === "next" ? "nextLandmark" : "prevLandmark" });
  const curve = /^(the )?(next|previous|other) (curve|line|function|element|shape)$/.exec(t);
  if (curve) return cmd({ type: curve[2] === "previous" ? "prevElement" : "nextElement" });

  // A bare page name ("library") opens it.
  const route = routeFor(t);
  if (route) return { kind: "navigate", route };

  // A question goes to the tutor. A short phrase may name a lesson ("hyperbola", "ohms law"); a
  // longer sentence that only mentions a topic word ("I have an image of a graph") is left to the
  // model, which can tell a lesson from a photo or the library.
  const words = t.split(" ").length;
  if (QUESTION.test(t)) return words >= 3 ? { kind: "askTutor", question: raw.trim().slice(0, 300) } : null;
  // A phrase that names a tool ("hear an equation") is also left to the model.
  return words <= 3 && !TOOL_WORDS.test(t) ? topic(t) : null;
}

/** Check an action from an untrusted source (the server's model) against the whitelist. */
export function isVoiceAction(value: unknown, isTopic?: (id: string) => boolean): value is VoiceAction {
  if (!value || typeof value !== "object") return false;
  const a = value as { kind?: unknown; route?: unknown; question?: unknown; topic?: unknown; title?: unknown; command?: { type?: unknown; dx?: unknown; dy?: unknown; mode?: unknown; scale?: unknown } };
  switch (a.kind) {
    case "start":
    case "lock":
    case "repeat":
    case "help":
    case "stop":
    case "playTour":
      return Object.keys(a).length === 1;
    case "navigate":
      return VOICE_ROUTES.some((r) => r.id === a.route);
    case "setVoice":
      return Object.keys(a).length === 2 && (VOICE_CHANGES as readonly unknown[]).includes((a as { change?: unknown }).change);
    case "askTutor":
      return typeof a.question === "string" && a.question.length > 0 && a.question.length <= 300;
    case "setSound":
      return Object.keys(a).length === 2 && (SOUND_CHANGES as readonly unknown[]).includes((a as { change?: unknown }).change);
    case "build":
      return Object.keys(a).length === 2 && isBuildSpec((a as { spec?: unknown }).spec);
    case "openTopic":
      return (
        typeof a.topic === "string" &&
        VOICE_TOPIC_ID.test(a.topic) &&
        typeof a.title === "string" &&
        a.title.length > 0 &&
        a.title.length <= 160 &&
        (isTopic ? isTopic(a.topic) : true)
      );
    case "command": {
      const c = a.command;
      if (!c || !(VOICE_COMMAND_TYPES as readonly unknown[]).includes(c.type)) return false;
      if (c.type === "move") {
        const ok = (v: unknown) => v === undefined || v === 1 || v === -1;
        return ok(c.dx) && ok(c.dy) && (c.scale === undefined || ["fine", "normal", "coarse"].includes(c.scale as string));
      }
      if (c.type === "setMode") return c.mode === "trace" || c.mode === "free" || c.mode === "walk";
      return true;
    }
    default:
      return false;
  }
}

/** What the app says back, so the student knows the command was understood. */
export function confirmAction(a: VoiceAction): string {
  switch (a.kind) {
    case "navigate":
      return `Opening ${VOICE_ROUTES.find((r) => r.id === a.route)!.label}.`;
    case "askTutor":
      return "Asking the tutor.";
    case "build":
      return "Building it.";
    case "setSound":
      return {
        lowerPitch: "Lower sounds.",
        higherPitch: "Higher sounds.",
        widerRange: "A wider pitch range.",
        narrowerRange: "A narrower pitch range.",
        mono: "Mono sound: both ears hear everything. Say where am I to hear the position.",
        stereo: "Stereo sound.",
        slowerSweep: "Playing curves slower.",
        fasterSweep: "Playing curves faster.",
        resetSound: "Sound settings reset.",
      }[a.change];
    case "openTopic":
      return `Opening the lesson: ${a.title}.`;
    case "help":
      return VOICE_HELP;
    case "setVoice":
      return {
        slower: "Speaking slower.",
        faster: "Speaking faster.",
        normalSpeed: "Back to normal speed.",
        male: "Switching to a male voice.",
        female: "Switching to a female voice.",
        urdu: "Speaking Urdu.",
        english: "Speaking English.",
        hindi: "Speaking Hindi.",
        arabic: "Speaking Arabic.",
        spanish: "Speaking Spanish.",
        french: "Speaking French.",
      }[a.change];
    default:
      return "";
  }
}
