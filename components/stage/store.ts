import type { TactileDoc } from "@unseen/tactile-schema";

/**
 * The diagram a page's Lab shows. The plot draws it itself; the stage uses it only to arrive from the
 * film (the camera comes down onto the plot box) and for the 3D relief view.
 */
export interface LabView {
  doc: TactileDoc;
  params: Readonly<Record<string, number>>;
  /** Where the orange point is, in the diagram's own units, or null when it is not drawn. */
  point: [number, number] | null;
  /** The 3D relief view: the printed plate lifts out of the paper. */
  relief: boolean;
}

/** The few values the HTML and the canvas share. A tiny store: get, set, subscribe. */
export interface StageState {
  /** Raw scroll progress through the Home film, 0 to 1, or null when no film is on the page. */
  film: number | null;
  /** How far the scroll has come through the coda, the stretch after the film, 0 to 1 (scenes/film/coda.ts). */
  coda: number;
  /** True while the parabola demo's sound is playing. */
  playing: boolean;
  /**
   * Where the demo has the point (diagram x), or null when it has not been played on this visit. It stays
   * after the sound has ended: the scroll takes the point on from there (`pointXAt`).
   */
  playX: number | null;
  /** How far to the right the demo has been heard (diagram x): the line stays lit up to here. */
  playHeard: number;
  /** Light mode: the same film as ink on paper. Remembered on this device. */
  lightsOn: boolean;
  /** App sound for scrubbing the film. Off by default; never remembered, so it never starts alone. */
  soundOn: boolean;
  /**
   * The part of the screen the picture lives in, in CSS pixels: [left, top, right, bottom]. The film
   * centres and sizes its shot inside it, so the picture never runs under the words; on a Lab page it
   * is the plot box, where the film's camera lands and the relief view is framed.
   */
  clear: [number, number, number, number] | null;
  /**
   * Where the words that stand on the film's printed page are, in CSS pixels, one box for each piece: the
   * paper stays plain under them. Empty when no film is on the page.
   */
  printWords: readonly [number, number, number, number][];
  /** When the opening's breath began (performance.now()), so the canvas breathes with the page's first frame. */
  pulseStart: number;
  /** The Diagram Lab's diagram, or null when the page has none. */
  lab: LabView | null;
  /**
   * What travels to the next page (Motion Guide, "What travels"): the graph and the point on it the
   * learner left, read once by the page that shows the same graph.
   */
  handover: { docId: string; at: [number, number] } | null;
}

let state: StageState = {
  film: null,
  coda: 0,
  playing: false,
  playX: null,
  playHeard: 0,
  lightsOn: false,
  soundOn: false,
  clear: null,
  printWords: [],
  pulseStart: 0,
  lab: null,
  handover: null,
};
const listeners = new Set<(s: StageState) => void>();

export const stage = {
  get: (): StageState => state,
  set(patch: Partial<StageState>): void {
    state = { ...state, ...patch };
    for (const l of listeners) l(state);
  },
  subscribe(listener: (s: StageState) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
