import {
  chartTones,
  heard,
  introduction,
  type Series,
  type Tone,
} from "./chart";

/**
 * Where the chart that was asked for last stands. "told": its line is being said. "playing": a note
 * for each value. "rest": stopped or finished, with the last value still marked. "silent": this
 * browser has no sound, so the table answers instead.
 */
export interface Hearing {
  chart: string;
  phase: "told" | "playing" | "rest" | "silent";
  at: number | null;
}

/** The voice, the sounds, the clock and the screen. The page brings the real ones. */
export interface ChartOutput {
  /** Wake the sound engine. Rejects where the browser has none. */
  start(): Promise<void>;
  /** Say a line and resolve when it has probably been heard. */
  tell(text: string): Promise<void>;
  say(text: string): void;
  /** End a line that is still being said. */
  hush(): void;
  note(tone: Tone): void;
  /** The sound of a missing value. */
  gap(): void;
  silence(): void;
  /** The length of one note. */
  wait(): Promise<void>;
  show(hearing: Hearing | null): void;
}

/**
 * Hears one chart at a time (PLAN 5b, "Hearing a chart"): the line first, then a note for each value
 * in table order, each shown at the moment it starts. Every run has its own number, so a run that
 * was stopped or replaced while it waited does nothing more.
 */
export class ChartPlayer {
  private run = 0;
  private now: { chart: string; series: Series; at: number | null } | null =
    null;

  constructor(private readonly out: ChartOutput) {}

  async hear(chart: string, series: Series): Promise<void> {
    this.stop("quietly");
    const me = ++this.run;
    const now = { chart, series, at: null as number | null };
    this.now = now;
    this.out.show({ chart, phase: "told", at: null });
    const sounds = await this.out.start().then(
      () => true,
      () => false,
    );
    if (me !== this.run) return;
    if (!sounds) {
      this.now = null;
      this.out.show({ chart, phase: "silent", at: null });
      return;
    }
    await this.out.tell(introduction(series));
    for (const [at, tone] of chartTones(series.points).entries()) {
      if (me !== this.run) return;
      if (tone) this.out.note(tone);
      else this.out.gap();
      now.at = at;
      this.out.show({ chart, phase: "playing", at });
      await this.out.wait();
    }
    if (me === this.run) this.out.say(`End of the chart. ${this.rest()}`);
  }

  /** End what plays. Nothing is said when silence is what was asked for. */
  stop(quietly?: "quietly"): void {
    if (!this.now) return;
    this.run++;
    const where = this.rest();
    this.out.hush();
    if (!quietly) this.out.say(where ? `Stopped at ${where}` : "Stopped.");
  }

  /** Silence, with the last value still marked. Answers with that value in words, if there was one. */
  private rest(): string {
    const { chart, series, at } = this.now!;
    this.now = null;
    this.out.silence();
    this.out.show(at === null ? null : { chart, phase: "rest", at });
    return at === null ? "" : `${heard(series.points[at]!, series.unit)}.`;
  }
}
