import type { Explorer, Speech } from "./explorer";

/**
 * Speech output bridge (ADR-009). Browser only.
 *
 * "screen-reader": writes into ARIA live regions so the user's own screen reader speaks with
 *   their own voice and speed. Best for regular blind users.
 * "voice": speaks with the browser's speech synthesis. Best for judges and sighted guests who
 *   have no screen reader running.
 * Both modes always update the live regions, so captions stay in sync for deaf-blind and sighted users.
 */
export type SpeechMode = "screen-reader" | "voice";

export interface SpeechBridgeOptions {
  mode: SpeechMode;
  /** Live region for polite messages (aria-live="polite"). */
  politeRegion?: HTMLElement | null;
  /** Live region for direct answers (aria-live="assertive"). */
  assertiveRegion?: HTMLElement | null;
  lang?: string;
  rate?: number;
}

export class SpeechBridge {
  private options: SpeechBridgeOptions;
  private last: Speech | null = null;
  private readonly unsubscribers: (() => void)[] = [];

  constructor(options: SpeechBridgeOptions) {
    this.options = options;
  }

  setMode(mode: SpeechMode): void {
    this.options = { ...this.options, mode };
    if (mode === "screen-reader") this.cancelVoice();
  }

  get mode(): SpeechMode {
    return this.options.mode;
  }

  attach(explorer: Explorer): void {
    this.unsubscribers.push(explorer.on("speech", (s) => this.say(s)));
  }

  detach(): void {
    for (const off of this.unsubscribers.splice(0)) off();
    this.cancelVoice();
  }

  /** Repeat the last message (the R key). */
  repeat(): void {
    if (this.last) this.say({ ...this.last, priority: "assertive" });
  }

  say(speech: Speech): void {
    this.last = speech;
    const region = speech.priority === "assertive" ? this.options.assertiveRegion : this.options.politeRegion;
    if (region) {
      // Clearing first makes screen readers announce a repeated identical message.
      region.textContent = "";
      setTimeout(() => {
        region.textContent = speech.text;
      }, 30);
    }
    if (this.options.mode === "voice" && typeof speechSynthesis !== "undefined") {
      if (speech.priority === "assertive") speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(speech.text);
      u.lang = this.options.lang ?? "en-US";
      u.rate = this.options.rate ?? 1.05;
      speechSynthesis.speak(u);
    }
  }

  private cancelVoice(): void {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }
}
