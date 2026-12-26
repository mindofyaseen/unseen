import type { Explorer, Speech } from "./explorer";
import { speechFor } from "./urdu";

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
  /** Force a BCP 47 language. Unset: the language chosen in this browser (ADR-039, ADR-055). */
  lang?: string;
  rate?: number;
}

export class SpeechBridge {
  private options: SpeechBridgeOptions;
  private last: Speech | null = null;
  /** What waits to be written into a live region that was just cleared. */
  private readonly waiting = new Map<HTMLElement, { texts: string[]; timer: ReturnType<typeof setTimeout> }>();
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
    for (const { timer } of this.waiting.values()) clearTimeout(timer);
    this.waiting.clear();
    this.cancelVoice();
  }

  /** Repeat the last message (the R key). */
  repeat(): void {
    if (this.last) this.say({ ...this.last, priority: "assertive" });
  }

  say(speech: Speech): void {
    this.last = speech;
    const out = this.localize(speech.text);
    const region = speech.priority === "assertive" ? this.options.assertiveRegion : this.options.politeRegion;
    if (region) this.write(region, out.text, out.regionLang);
    if (this.options.mode === "voice" && typeof speechSynthesis !== "undefined") {
      if (speech.priority === "assertive") speechSynthesis.cancel();
      speechSynthesis.speak(this.utterance(out));
    }
  }

  /** Clearing first makes screen readers announce a repeated identical message. What comes meanwhile is read with it. */
  private write(region: HTMLElement, text: string, lang: string): void {
    const waiting = this.waiting.get(region);
    region.lang = lang;
    if (waiting) {
      waiting.texts.push(text);
      return;
    }
    const texts = [text];
    region.textContent = "";
    const timer = setTimeout(() => {
      this.waiting.delete(region);
      region.textContent = texts.join(" ");
    }, 30);
    this.waiting.set(region, { texts, timer });
  }

  /** The text for the live regions and the utterance settings, in the chosen language. */
  private localize(text: string) {
    if (this.options.lang) return { text, regionLang: this.options.lang, spokenText: text, lang: this.options.lang, voice: null };
    const s = speechFor(text);
    return { ...s, regionLang: s.code };
  }

  private utterance(out: { spokenText: string; lang: string; voice: SpeechSynthesisVoice | null }): SpeechSynthesisUtterance {
    const u = new SpeechSynthesisUtterance(out.spokenText);
    u.lang = out.lang;
    if (out.voice) u.voice = out.voice;
    u.rate = this.options.rate ?? 1.05;
    return u;
  }

  /**
   * Say something and resolve when it has probably been heard: on the utterance's end event in
   * voice mode, or after an estimated reading time for screen readers. Used by guided sequences
   * such as the sound legend.
   */
  speak(text: string, priority: Speech["priority"] = "polite"): Promise<void> {
    const estimate = 500 + text.length * 65;
    if (this.options.mode === "voice" && typeof speechSynthesis !== "undefined") {
      return new Promise((resolve) => {
        this.last = { text, priority } as Speech;
        const out = this.localize(text);
        const region = priority === "assertive" ? this.options.assertiveRegion : this.options.politeRegion;
        if (region) {
          region.lang = out.regionLang;
          region.textContent = out.text;
        }
        const u = this.utterance(out);
        const done = () => resolve();
        u.onend = done;
        u.onerror = done;
        setTimeout(done, estimate * 2); // some browsers never fire onend
        speechSynthesis.speak(u);
      });
    }
    this.say({ text, priority } as Speech);
    return new Promise((r) => setTimeout(r, estimate));
  }

  private cancelVoice(): void {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }
}
