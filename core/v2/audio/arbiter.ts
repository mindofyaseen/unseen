/**
 * The audio collision guard (Unseen 2.0, items 1.11 and 2.3). Every sound of the app asks the
 * arbiter before it plays, so two things never talk over each other:
 *
 *   alert   a warning that must be heard (a wrong answer, a lost connection)
 *   mic     the microphone is listening: everything else goes quiet so speech is understood
 *   speech  the app or the tutor is talking
 *   earcon  a short sound for a key point, a gap or a ping
 *   tone    the continuous tone of a curve
 *
 * A higher channel ducks every lower one. Speech never interrupts a listening microphone: it waits.
 * Pure state with a listener, so the same rules run in tests and in the browser.
 */
export type Channel = "alert" | "mic" | "speech" | "earcon" | "tone";

export const CHANNELS: readonly Channel[] = ["alert", "mic", "speech", "earcon", "tone"];
const RANK: Record<Channel, number> = { alert: 4, mic: 3, speech: 2, earcon: 1, tone: 0 };

/** How loud a lower channel stays under each higher one, from 0 (silent) to 1. */
export const DUCK: Record<Channel, number> = { alert: 0.1, mic: 0, speech: 0.25, earcon: 0.6, tone: 1 };

export interface ArbiterState {
  active: ReadonlySet<Channel>;
  gain: Readonly<Record<Channel, number>>;
}

export class AudioArbiter {
  private readonly holds = new Map<Channel, number>();
  private readonly listeners = new Set<(s: ArbiterState) => void>();

  /** Start a channel. Returns the function that ends it. Ends are counted, so two speakers both release. */
  claim(channel: Channel): () => void {
    this.holds.set(channel, (this.holds.get(channel) ?? 0) + 1);
    this.emit();
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const n = (this.holds.get(channel) ?? 1) - 1;
      if (n <= 0) this.holds.delete(channel);
      else this.holds.set(channel, n);
      this.emit();
    };
  }

  /** May this channel start now? Speech and earcons wait while the microphone listens. */
  mayStart(channel: Channel): boolean {
    if (channel === "alert") return true;
    if (this.holds.has("mic") && channel !== "mic") return false;
    return true;
  }

  /** The gain a channel plays at now: the strongest duck of any higher active channel. */
  gainOf(channel: Channel): number {
    let g = 1;
    for (const other of this.holds.keys()) if (RANK[other] > RANK[channel]) g = Math.min(g, DUCK[other]);
    return g;
  }

  state(): ArbiterState {
    const gain = Object.fromEntries(CHANNELS.map((c) => [c, this.gainOf(c)])) as Record<Channel, number>;
    return { active: new Set(this.holds.keys()), gain };
  }

  subscribe(fn: (s: ArbiterState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state());
    return () => this.listeners.delete(fn);
  }

  /** Stop all sound: every channel ends at once. */
  reset(): void {
    this.holds.clear();
    this.emit();
  }

  private emit() {
    const s = this.state();
    for (const fn of this.listeners) fn(s);
  }
}
