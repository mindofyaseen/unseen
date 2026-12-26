"use client";

import {
  AudioRenderer,
  BlindfoldChallenge,
  Explorer,
  Haptics,
  HomeworkSession,
  SpeechBridge,
  keyToAction,
  sonifyFor,
  type ChallengeSpec,
  type Command,
  type ExplorerMode,
  type SoundProfile,
  type SoundStyle,
} from "@unseen/engine";
import type { TactileDoc, Task } from "@unseen/tactile-schema";
import { keyPointsOf, partName, type KeyPoint } from "@/scenes/lab/plot";
import { diagramKeys, spokenKeys } from "@/components/access/keys";
import { onStopAllAudio } from "./audioBus";

/** Everything the Lab's HTML shows about the engine, as one snapshot. */
export interface LabState {
  active: boolean;
  mode: ExplorerMode;
  /** The point, in the diagram's units, or null before the first start. */
  at: [number, number] | null;
  /** The name of the curve or part the point is on, and its id. */
  element: string | null;
  elementId: string | null;
  params: Readonly<Record<string, number>>;
  /** "End of curve", shown once when the point reaches an edge, until the next move. */
  edge: boolean;
  /** Answering (task contexts): placed marks, completed connections and a first endpoint waiting for its second. */
  marks: [number, number][];
  edges: [string, string][];
  selected: string | null;
  /** The engine's key points for the current values. */
  landmarks: KeyPoint[];
  /** The engine's full explanation of the shape, after Describe; shown until the next one. */
  description: string | null;
  /** The engine's latest words, shown in walk mode, where a choice is named before the point moves. */
  said: string | null;
  /** Whether the browser let sound start: "waiting" until it answers. */
  sound: "waiting" | "on" | "blocked";
  /** Where sounds have been heard (thinned), and the newest few, each sending one ring. */
  heard: [number, number][];
  pings: { at: [number, number]; n: number }[];
  /** Counts every Where am I, so the ring around the point can close once each time. */
  where: number;
  /** Counts every key point reached by Next or Previous key point, for the margin tick. */
  landmark: number;
}

const IDLE: LabState = {
  active: false,
  mode: "trace",
  at: null,
  element: null,
  elementId: null,
  params: {},
  edge: false,
  marks: [],
  edges: [],
  selected: null,
  landmarks: [],
  description: null,
  said: null,
  sound: "waiting",
  heard: [],
  pings: [],
  where: 0,
  landmark: 0,
};

/** Most places kept as heard; older ones are thinned evenly, so the whole exploration stays covered. */
const HEARD_LIMIT = 300;
/** Rings drawn at once. */
const RINGS = 3;

export interface StartOptions {
  params?: Readonly<Record<string, number>>;
  /** Where to begin, when the point travelled in from another page or a tour step. */
  at?: [number, number] | null;
  /** Answering: wraps the explorer in a homework session (mark, connect, undo, submit). */
  task?: Task;
  /** Find by sound: wraps the explorer in the challenge, which refuses moves that give the answer away. */
  challenge?: ChallengeSpec;
  profile: SoundProfile;
  style: SoundStyle;
  voice: boolean;
  haptics: boolean;
}

/**
 * The Diagram Lab's engine: one explorer with its sound, speech, haptics and (in a task) its
 * homework session or challenge. It is the only place the page talks to `@unseen/engine`; it
 * publishes a snapshot (point, key points, where sound has been) for the plot and the HTML. It never
 * speaks by itself: the engine's own speech goes to the page's live regions through `SpeechBridge`.
 */
export class LabEngine {
  private audio: AudioRenderer | null = null;
  private haptics: Haptics | null = null;
  private readonly speech: SpeechBridge;
  private explorer: Explorer | null = null;
  homework: HomeworkSession | null = null;
  challenge: BlindfoldChallenge | null = null;
  private offs: (() => void)[] = [];
  private listeners = new Set<() => void>();
  private snapshot: LabState = IDLE;
  private pings = 0;
  private describing = false;
  private soundStart: Promise<boolean> = Promise.resolve(false);

  private readonly offBus: () => void;

  constructor(
    regions: { polite: HTMLElement | null; assertive: HTMLElement | null },
    voice: boolean,
  ) {
    this.speech = new SpeechBridge({
      mode: voice ? "voice" : "screen-reader",
      politeRegion: regions.polite,
      assertiveRegion: regions.assertive,
    });
    this.offBus = onStopAllAudio(() => this.audio?.silence());
  }

  get state(): LabState {
    return this.snapshot;
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private patch(next: Partial<LabState>): void {
    this.snapshot = { ...this.snapshot, ...next };
    for (const l of this.listeners) l();
  }

  /** The audio renderer, made on first use. Start it only inside a click or key press. */
  sound(style: SoundStyle = "musical"): AudioRenderer {
    this.audio ??= new AudioRenderer({ style });
    return this.audio;
  }

  get explorerNow(): Explorer | null {
    return this.explorer;
  }

  get hapticsAvailable(): boolean {
    this.haptics ??= new Haptics();
    return this.haptics.driver !== "none";
  }

  /**
   * Begin exploring (from a click or key press). The explorer starts at once; sound joins as soon as
   * the browser allows it, and if it cannot (autoplay rules, a busy audio device), exploring still
   * works by the reading, speech and the buttons, and `sound` says so.
   */
  async start(doc: TactileDoc, o: StartOptions): Promise<void> {
    this.release();
    const audio = this.sound(o.style);
    audio.setStyle(o.style);
    this.soundStart = audio.start().then(
      () => {
        this.patch({ sound: "on" });
        return true;
      },
      () => {
        this.patch({ sound: "blocked" });
        return false;
      },
    );
    this.speech.setMode(o.voice ? "voice" : "screen-reader");
    this.haptics ??= new Haptics();
    this.haptics.setEnabled(o.haptics);
    const open = { sonify: sonifyFor(o.profile), params: o.params };
    let explorer: Explorer;
    if (o.challenge) {
      this.challenge = new BlindfoldChallenge(doc, o.challenge, open);
      explorer = this.challenge.explorer;
    } else if (o.task) {
      this.homework = new HomeworkSession(doc, o.task, open);
      explorer = this.homework.explorer;
      this.offs.push(
        this.homework.on("marks", ({ marks }) =>
          this.patch({ marks: marks.map((m) => [m[0], m[1]]) }),
        ),
        this.homework.on("edges", ({ edges, selected }) =>
          this.patch({ edges: [...edges], selected }),
        ),
        this.homework.on("message", ({ text }) =>
          this.speech.say({ text, priority: "assertive" }),
        ),
      );
    } else explorer = new Explorer(doc, open);
    this.explorer = explorer;
    audio.attach(explorer);
    this.speech.attach(explorer);
    this.haptics.attach(explorer);
    const landmarksNow = () => keyPointsOf(explorer.landmarks);
    this.offs.push(
      explorer.on("cursor", ({ at, mode, elementId }) =>
        this.patch({
          at: [at[0], at[1]],
          mode,
          element: partName(doc, elementId),
          elementId,
          edge: false,
        }),
      ),
      explorer.on("params", ({ values }) =>
        this.patch({ params: { ...values } }),
      ),
      explorer.on("landmarks", () => this.patch({ landmarks: landmarksNow() })),
      explorer.on("tone", (t) => {
        const p = explorer.position;
        if (!t.active || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))
          return;
        const at: [number, number] = [p[0], p[1]];
        let heard = [...this.snapshot.heard, at];
        if (heard.length > HEARD_LIMIT)
          heard = heard.filter((_, i) => i % 2 === 0 || i === heard.length - 1);
        this.patch({
          heard,
          pings: [...this.snapshot.pings, { at, n: ++this.pings }].slice(
            -RINGS,
          ),
        });
      }),
      explorer.on("cue", (c) => {
        if (c.kind === "boundary") this.patch({ edge: true });
      }),
      // Describe's words, shown as well as spoken (Motion Guide: "Describe opens the full explanation").
      explorer.on("speech", ({ text }) => {
        if (this.describing) {
          this.describing = false;
          this.patch({ description: text });
        } else this.patch({ said: text });
      }),
    );
    this.patch({
      ...IDLE,
      active: true,
      mode: explorer.currentMode,
      at: [explorer.position[0], explorer.position[1]],
      element: partName(doc, explorer.focusedElementId),
      elementId: explorer.focusedElementId,
      params: { ...explorer.params },
      landmarks: landmarksNow(),
    });
    // Begin at that place, through `run`: a homework keeps it, so the teacher's replay begins there too.
    if (o.at && Number.isFinite(o.at[0]))
      this.run({
        type: "moveTo",
        x: o.at[0],
        // A curve can have no value there.
        y: Number.isFinite(o.at[1]) ? o.at[1] : undefined,
      });
  }

  /** Stop exploring: release the keys, silence the trace and keep the last reading. */
  stop(): void {
    this.release();
    this.patch({ active: false, edge: false, pings: [] });
  }

  private release(): void {
    for (const off of this.offs.splice(0)) off();
    this.audio?.detach();
    this.audio?.silence();
    this.speech.detach();
    this.haptics?.detach();
    this.homework?.dispose();
    this.homework = null;
    this.explorer?.dispose();
    this.explorer = null;
    this.challenge = null;
  }

  /** Run one explorer command, through the challenge or the homework session when there is one. */
  run(cmd: Command): boolean {
    if (this.challenge) return this.challenge.command(cmd);
    if (cmd.type === "describe") this.describing = true;
    if (this.homework) this.homework.command(cmd);
    else if (this.explorer) this.explorer.command(cmd);
    else return false;
    if (cmd.type === "whereAmI") this.patch({ where: this.snapshot.where + 1 });
    if (cmd.type === "nextLandmark" || cmd.type === "prevLandmark")
      this.patch({ landmark: this.snapshot.landmark + 1 });
    return true;
  }

  /** A key in the explorer. Returns the action the page must finish itself (lock), or true if handled. */
  key(e: KeyboardEvent): "lock" | boolean {
    const explorer = this.explorer;
    if (!explorer) return false;
    const action = keyToAction(e, explorer.currentMode);
    if (!action) return false;
    e.preventDefault();
    switch (action.kind) {
      case "command":
        this.run(action.command);
        return true;
      case "repeat":
        this.repeat();
        return true;
      case "help":
        this.help();
        return true;
      case "lock":
        if (this.challenge) return "lock";
        this.run({ type: "whereAmI" });
        return true;
      case "mark":
        if (!this.homework) return false;
        this.homework.mark();
        return true;
      case "connect":
        if (!this.homework) return false;
        this.homework.connect();
        return true;
      case "undo":
        if (!this.homework) return false;
        this.undo();
        return true;
    }
  }

  /** Say the last message again (R). */
  repeat(): void {
    this.speech.repeat();
  }

  /** Read the keys (H or ?). */
  help(): void {
    this.say(spokenKeys(diagramKeys(!!this.homework)), "assertive");
  }

  mark(): void {
    this.homework?.mark();
  }

  connect(): void {
    this.homework?.connect();
  }

  /**
   * Connect two junctions chosen by name: the point goes to each in turn and connects there, so the
   * answer and its replay log are the same as connecting by keys. A waiting first end is let go first.
   */
  connectAt(ends: readonly [number, number][]): void {
    const hw = this.homework;
    if (!hw) return;
    if (this.state.selected) hw.undo();
    for (const [x, y] of ends) {
      hw.command({ type: "moveTo", x, y });
      hw.connect();
    }
  }

  /** Undo: the engine takes back an unfinished connection first, then the newest answer. */
  undo(): void {
    this.homework?.undo();
  }

  setStyle(style: SoundStyle): void {
    this.sound(style).setStyle(style);
  }

  setHaptics(on: boolean): void {
    this.haptics ??= new Haptics();
    this.haptics.setEnabled(on);
  }

  setProfile(profile: SoundProfile): void {
    this.explorer?.setSonify(sonifyFor(profile));
  }

  setVoice(on: boolean): void {
    this.speech.setMode(on ? "voice" : "screen-reader");
  }

  /** True once sound is running; false if the browser refused it or it did not start within `ms`. */
  soundReady(ms = 1500): Promise<boolean> {
    return Promise.race([
      this.soundStart,
      new Promise<boolean>((r) => setTimeout(() => r(false), ms)),
    ]);
  }

  /** Close the shown description. */
  closeDescription(): void {
    this.patch({ description: null });
  }

  /** Say something through the live regions (and the built-in voice when it is on). */
  say(text: string, priority: "polite" | "assertive" = "polite"): void {
    this.speech.say({ text, priority });
  }

  /** Say something and resolve when it has probably been heard. */
  speak(
    text: string,
    priority: "polite" | "assertive" = "polite",
  ): Promise<void> {
    return this.speech.speak(text, priority);
  }

  dispose(): void {
    this.offBus();
    this.release();
    void this.audio?.close();
    this.audio = null;
    this.listeners.clear();
  }
}
