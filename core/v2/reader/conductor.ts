import { soundDuration, speakNumber, type SoundId } from "@unseen/engine";
import type { LandmarkKind, SceneLayer, TactileDoc } from "@unseen/tactile-schema";
import { z } from "zod";
import { announceLayer, layerHint } from "../layers/layers";
import { DisclosureGate } from "../neuro/disclosure";
import { assertBreaths, chunkFacts, spokenBreaths } from "../neuro/chunker";
import { PredictionGate } from "../neuro/prediction";
import type { ProsodyPart } from "../prosody/prosody";
import { gateScene } from "../sceneGraph/gate";
import type { SceneGraph, SceneKeyPoint } from "../sceneGraph/types";
import { ResumeStateSchema, type ResumeState } from "./cursor";
import { splitSentences } from "./segment";

/**
 * The AI Conductor (Unseen 2.0). A fixed, calm walk through one diagram met while reading, then back
 * to the exact sentence. "AI" is the name students know; there is no model call here, so every run
 * is the same and can be tested:
 *   1. overview: a sweep of the shape (about 2 seconds) and exactly one orienting sentence
 *   2. layer 1, layer 2, layer 3, through the disclosure gate (never a layer before the shape)
 *   3. predict: the student guesses where the key point is before it is told (prediction gate)
 *   4. reveal: the answer, only after a guess or an allowed skip
 *   5. resume: a resume signal with the exact place to go on reading
 * Every spoken output passes chunkFacts, so no breath holds more than four facts. At any time the
 * student can say "repeat" (the last output again), "back to reading" (resume now) or "skip" (resume
 * now; while a guess is asked, skip the guess instead, which the prediction gate may refuse).
 */

export type ConductorStep = "overview" | "layer-1" | "layer-2" | "layer-3" | "predict" | "reveal" | "resume";

/** A sound for the browser to play: an engine sound, or the sweep of the shape by the audio renderer. */
export type ConductorSound = SoundId | "shape-sweep";

export interface ConductorCue {
  sound: ConductorSound;
  durationMs: number;
}

export interface ResumeSignal {
  kind: "resume";
  resumeState: ResumeState;
  reason: "finished" | "back" | "skip";
}

export interface ConductorOutput {
  step: ConductorStep;
  /** The facts of each breath, at most four per breath. */
  breaths: string[][];
  /** The same breaths as prosody parts, with a long pause between breaths. */
  speak: ProsodyPart[];
  cues: ConductorCue[];
  /** True once the resume signal was sent. */
  done: boolean;
  /** Set while the conductor waits for a guess. */
  awaiting?: "prediction";
  resume?: ResumeSignal;
}

export type ConductorCommand = "continue" | "skip" | "repeat" | "back";
export type ConductorInput = ConductorCommand | { kind: "predict"; value: number | string } | string | number;

const OptionsSchema = z.object({
  /** Length of the overview sweep in ms. The design asks for about 2 seconds. */
  sweepMs: z.number().int().min(1000).max(4000).default(2000),
  /** Hints a student hears before a skip of the guess is allowed. */
  skipAfterHints: z.number().int().min(0).max(5).default(1),
  /** The id the disclosure gate files the layers under. Defaults to the document id. */
  sceneId: z.string().min(1).max(120).optional(),
  powerUser: z.boolean().default(false),
});
export type ConductorOptions = z.input<typeof OptionsSchema> & {
  /** Share the student's disclosure state with the Lab. */
  disclosure?: DisclosureGate;
  /** Share the student's prediction history. */
  prediction?: PredictionGate;
};

export class ConductorError extends Error {
  constructor(readonly issues: string[]) {
    super(`The diagram cannot be explored: ${issues.join("; ")}`);
    this.name = "ConductorError";
  }
}

/** Which key point the guess is about: the one a teacher would ask about first. */
const PRIORITY: LandmarkKind[] = ["vertex", "max", "min", "root", "intercept", "intersection", "inflection", "corner", "node", "custom"];

const KIND_WORDS: Record<LandmarkKind, string> = {
  vertex: "vertex", root: "root", intercept: "intercept", intersection: "crossing point", max: "highest point", min: "lowest point",
  inflection: "bend point", node: "junction", corner: "corner", custom: "marked point",
};

const KIND_SOUNDS: Record<LandmarkKind, SoundId> = {
  vertex: "vertex", root: "root", intercept: "intercept", intersection: "intersection", max: "peak", min: "valley",
  inflection: "inflection", node: "node", corner: "corner", custom: "point",
};

const cue = (sound: SoundId): ConductorCue => ({ sound, durationMs: Math.round(soundDuration(sound) * 1000) });

export function keyLandmark(scene: SceneGraph): SceneKeyPoint | null {
  for (const kind of PRIORITY) {
    const hit = scene.keyPoints.find((k) => k.kind === kind);
    if (hit) return hit;
  }
  return null;
}

/** The facts of one announcement: one per sentence, so chunkFacts can count them. */
const facts = (...texts: string[]) => texts.flatMap((t) => splitSentences(t));

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export class Conductor {
  readonly doc: TactileDoc;
  readonly scene: SceneGraph;
  readonly resumeState: ResumeState;
  readonly landmark: SceneKeyPoint | null;
  private readonly steps: ConductorStep[];
  private readonly sceneId: string;
  private readonly sweepMs: number;
  private readonly disclosure: DisclosureGate;
  private readonly prediction: PredictionGate;
  private readonly predictionId: string;
  private index = 0;
  private awaiting = false;
  private last: ConductorOutput | null = null;
  private finished: ConductorOutput | null = null;

  constructor(doc: unknown, resumeState: ResumeState, options: ConductorOptions = {}) {
    const opts = OptionsSchema.parse({ sweepMs: options.sweepMs, skipAfterHints: options.skipAfterHints, sceneId: options.sceneId, powerUser: options.powerUser });
    const gate = gateScene(doc);
    if (!gate.ok) throw new ConductorError(gate.issues.map((i) => i.message));
    this.doc = gate.doc;
    this.scene = gate.scene;
    this.resumeState = ResumeStateSchema.parse(resumeState);
    this.sceneId = opts.sceneId ?? gate.doc.id;
    this.sweepMs = opts.sweepMs;
    this.disclosure = options.disclosure ?? new DisclosureGate({ powerUser: opts.powerUser });
    this.prediction = options.prediction ?? new PredictionGate({ skipAfterHints: opts.skipAfterHints });
    this.predictionId = `${this.sceneId}:key-point`;
    this.landmark = keyLandmark(gate.scene);
    this.steps = ["overview", "layer-1", "layer-2", "layer-3", ...(this.landmark ? (["predict", "reveal"] as const) : []), "resume"];
  }

  /** The step the next call to next() will play. */
  get step(): ConductorStep {
    return this.finished ? "resume" : this.steps[this.index]!;
  }

  get done(): boolean {
    return this.finished !== null;
  }

  /** Move on. Without input this plays the next step; see the class note for the commands. */
  next(input?: ConductorInput): ConductorOutput {
    if (this.finished) return this.finished;
    const command = normalize(input);
    if (command.kind === "repeat") return this.last ?? this.play();
    if (command.kind === "back") return this.finish("back");
    if (this.awaiting) return this.answer(command);
    if (command.kind === "skip") return this.finish("skip");
    return this.play();
  }

  private out(step: ConductorStep, factList: string[], cues: ConductorCue[], extra: Partial<ConductorOutput> = {}): ConductorOutput {
    const breaths = chunkFacts(factList);
    assertBreaths(breaths);
    const output: ConductorOutput = { step, breaths, speak: spokenBreaths(breaths), cues, done: false, ...extra };
    this.last = output;
    return output;
  }

  private play(): ConductorOutput {
    const step = this.steps[this.index]!;
    switch (step) {
      case "overview":
        this.index++;
        return this.out("overview", [this.overviewSentence()], [{ sound: "shape-sweep", durationMs: this.sweepMs }]);
      case "layer-1":
      case "layer-2":
      case "layer-3":
        return this.layer(Number(step.slice(-1)) as SceneLayer);
      case "predict":
        return this.ask();
      case "reveal":
        return this.reveal();
      case "resume":
        return this.finish("finished");
    }
  }

  private overviewSentence(): string {
    const title = this.doc.meta.title.replace(/[.!?]+/g, "").replace(/\s+/g, " ").trim();
    const shapes = this.scene.items.filter((i) => i.role === "shape" && i.layer === 1).length;
    return `This is ${title}, with ${plural(shapes, "shape", "shapes")}; first, listen to its overall shape.`;
  }

  private layer(layer: SceneLayer): ConductorOutput {
    const answer = this.disclosure.markHeard(this.sceneId, layer);
    if (!answer.allowed) {
      // Go back to the layer the gate asks for. The walk is in order, so this only happens with a shared gate.
      const back = this.steps.indexOf(`layer-${answer.suggest ?? 1}` as ConductorStep);
      if (back >= 0) this.index = back;
      return this.out(`layer-${layer}` as ConductorStep, facts(answer.message), [cue("error")]);
    }
    this.index++;
    const cues: ConductorCue[] =
      layer === 1 ? [{ sound: "shape-sweep", durationMs: this.sweepMs }] : layer === 2 ? [cue("axis-x"), cue("axis-y")] : [cue("grid")];
    const hint = layerHint(this.scene, layer);
    return this.out(`layer-${layer}` as ConductorStep, facts(announceLayer(this.scene, layer), ...(hint ? [hint] : [])), cues);
  }

  private where(): string {
    const k = this.landmark!;
    return `x ${speakNumber(k.at[0])}, y ${speakNumber(k.at[1])}`;
  }

  private ask(): ConductorOutput {
    const k = this.landmark!;
    const { x } = this.doc.space;
    if (this.prediction.stage(this.predictionId) !== "asked") {
      this.prediction.ask({ id: this.predictionId, kind: "numeric", truth: k.at[0], tolerance: Math.max(0.25, (x.max - x.min) / 20) });
    }
    this.awaiting = true;
    return this.out("predict", [`Before I tell you: where do you think the ${KIND_WORDS[k.kind]} is?`, "Say its x value, or say skip."], [cue("listening")], { awaiting: "prediction" });
  }

  private hintText(): string {
    const k = this.landmark!;
    const { x } = this.doc.space;
    const third = (x.max - x.min) / 3;
    const side = k.at[0] < x.min + third ? "on the left side" : k.at[0] > x.max - third ? "on the right side" : "near the middle";
    return `A hint: the ${KIND_WORDS[k.kind]} is ${side} of the diagram.`;
  }

  private answer(command: Command): ConductorOutput {
    if (command.kind === "predict") {
      const r = this.prediction.predict(this.predictionId, command.value);
      if (!r.ok) return this.out("predict", facts(r.reason), [cue("error")], { awaiting: "prediction" });
      this.awaiting = false;
      this.index = this.steps.indexOf("reveal");
      return this.reveal();
    }
    if (command.kind === "skip") {
      const r = this.prediction.skip(this.predictionId);
      if (r.ok) {
        this.awaiting = false;
        this.index = this.steps.indexOf("reveal");
        return this.reveal();
      }
      this.prediction.hint(this.predictionId);
      return this.out("predict", [this.hintText(), "Have a guess, or say skip again."], [cue("help")], { awaiting: "prediction" });
    }
    // Any other input: the gate refuses the reveal, and says why.
    const refused = this.prediction.reveal(this.predictionId);
    return this.out("predict", facts(refused.ok ? "Say its x value, or say skip." : refused.reason), [cue("listening")], { awaiting: "prediction" });
  }

  private reveal(): ConductorOutput {
    const k = this.landmark!;
    const r = this.prediction.reveal(this.predictionId);
    if (!r.ok) {
      this.awaiting = true;
      this.index = this.steps.indexOf("predict");
      return this.out("predict", facts(r.reason), [cue("listening")], { awaiting: "prediction" });
    }
    this.index = this.steps.indexOf("resume");
    const outcome = r.value;
    const verdict =
      outcome.prediction === null
        ? "You skipped the guess; that is fine."
        : outcome.withinTolerance
          ? `Your guess, ${typeof outcome.prediction === "number" ? speakNumber(outcome.prediction) : outcome.prediction}, was close.`
          : `Your guess was ${typeof outcome.prediction === "number" ? speakNumber(outcome.prediction) : outcome.prediction}.`;
    return this.out("reveal", [`The ${KIND_WORDS[k.kind]} is at ${this.where()}.`, verdict], [cue(KIND_SOUNDS[k.kind])]);
  }

  private finish(reason: ResumeSignal["reason"]): ConductorOutput {
    this.awaiting = false;
    const output = this.out("resume", ["Back to reading."], [cue("confirm")], { done: true, resume: { kind: "resume", resumeState: this.resumeState, reason } });
    this.finished = output;
    return output;
  }

  /** The disclosure state, to save with the student's settings. */
  disclosureState() {
    return this.disclosure.toJSON();
  }

  predictionState() {
    return this.prediction.toJSON();
  }
}

type Command = { kind: ConductorCommand } | { kind: "predict"; value: number | string };

const BACK = /^(back( to reading)?|stop|resume|go back|continue reading)$/;

function normalize(input: ConductorInput | undefined): Command {
  if (input === undefined) return { kind: "continue" };
  if (typeof input === "number") return { kind: "predict", value: input };
  if (typeof input === "object") return { kind: "predict", value: input.value };
  const text = input.trim().toLowerCase().replace(/[.!?]+$/, "");
  if (text === "" || text === "continue" || text === "next") return { kind: "continue" };
  if (text === "skip") return { kind: "skip" };
  if (text === "repeat" || text === "again" || text === "say again") return { kind: "repeat" };
  if (BACK.test(text)) return { kind: "back" };
  const number = Number(text.replace(/^x\s*(=|equals)?\s*/, "").replace(/^minus\s+/, "-"));
  return { kind: "predict", value: Number.isFinite(number) ? number : input.trim() };
}

/** Start the conductor for one diagram. Throws ConductorError when the diagram does not pass the gate. */
export function createConductor(doc: unknown, resumeState: ResumeState, options: ConductorOptions = {}): Conductor {
  return new Conductor(doc, resumeState, options);
}
