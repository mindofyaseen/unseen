import { SceneLayer } from "@unseen/tactile-schema";
import { z } from "zod";

/**
 * The progressive disclosure gate (Unseen 2.0, neuro rules). The three layer explorer in
 * core/v2/layers says what each layer plays; this gate says when a student may open it. Layer 1
 * (the shape) is always open. Layer 2 (axes and key points) needs layer 1 heard first. Layer 3
 * (grid, labels and Braille) needs layers 1 and 2. A power user, who knows the app, may go to
 * layer 3 straight after layer 1, but never skips the shape: the shape is what every later detail
 * hangs on (Mayer and Moreno 2003, pretraining and segmenting).
 *
 * The state is plain data, so it can be saved in local storage and checked again on load.
 */

export const DisclosureStateSchema = z.object({
  powerUser: z.boolean(),
  /** Layers heard, per scene id. */
  heard: z.record(z.string().min(1).max(120), z.array(SceneLayer).max(3)),
});
export type DisclosureState = z.infer<typeof DisclosureStateSchema>;

export type DisclosureReason = "open" | "needs-layer-1" | "needs-layer-2";

export interface DisclosureAnswer {
  allowed: boolean;
  reason: DisclosureReason;
  /** The layer to listen to first, when the request was refused. */
  suggest?: SceneLayer;
  /** A short sentence for the student. */
  message: string;
}

export class DisclosureGate {
  private state: DisclosureState;

  constructor(opts: { powerUser?: boolean; state?: unknown } = {}) {
    const saved = opts.state === undefined ? undefined : DisclosureStateSchema.parse(opts.state);
    this.state = {
      powerUser: opts.powerUser ?? saved?.powerUser ?? false,
      heard: saved ? Object.fromEntries(Object.entries(saved.heard).map(([k, v]) => [k, [...new Set(v)].sort()])) : {},
    };
  }

  get powerUser(): boolean {
    return this.state.powerUser;
  }

  setPowerUser(on: boolean): void {
    this.state = { ...this.state, powerUser: on };
  }

  /** Has the student heard this layer of this scene? */
  hasHeard(sceneId: string, layer: SceneLayer): boolean {
    return this.state.heard[sceneId]?.includes(layer) ?? false;
  }

  /** Mark a layer as heard. Only an allowed layer can be marked; returns the answer either way. */
  markHeard(sceneId: string, layer: SceneLayer): DisclosureAnswer {
    const answer = this.request(sceneId, layer);
    if (answer.allowed && !this.hasHeard(sceneId, layer)) {
      const list = [...(this.state.heard[sceneId] ?? []), layer].sort();
      this.state = { ...this.state, heard: { ...this.state.heard, [sceneId]: list } };
    }
    return answer;
  }

  /** May the student open this layer now? Never changes the state. */
  request(sceneId: string, layer: SceneLayer): DisclosureAnswer {
    SceneLayer.parse(layer);
    if (layer === 1) return { allowed: true, reason: "open", message: "Layer 1, the shape." };
    if (!this.hasHeard(sceneId, 1))
      return { allowed: false, reason: "needs-layer-1", suggest: 1, message: "Listen to the shape first. Press 1." };
    if (layer === 3 && !this.state.powerUser && !this.hasHeard(sceneId, 2))
      return { allowed: false, reason: "needs-layer-2", suggest: 2, message: "Listen to the axes and key points first. Press 2." };
    return { allowed: true, reason: "open", message: layer === 2 ? "Layer 2, axes and key points." : "Layer 3, grid, labels and Braille." };
  }

  /** Forget one scene, for a new diagram with the same id. */
  reset(sceneId: string): void {
    const { [sceneId]: _gone, ...rest } = this.state.heard;
    this.state = { ...this.state, heard: rest };
  }

  toJSON(): DisclosureState {
    return { powerUser: this.state.powerUser, heard: Object.fromEntries(Object.entries(this.state.heard).map(([k, v]) => [k, [...v]])) };
  }

  static fromJSON(json: unknown): DisclosureGate {
    return new DisclosureGate({ state: json });
  }
}
