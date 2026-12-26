import {
  LANGUAGES,
  SPEECH_LANGUAGES,
  speechFor,
  type SpeechLanguage,
} from "@unseen/engine";
import type { RequestState } from "@/components/ui/Request";

/** The natural voices, with the sentence each of them reads. They speak English only (ADR-055). */
export const NATURAL = LANGUAGES.find((l) => l.code === "en")!;
/** The sentence for trying a language: one the language packs know, so it is really spoken in it. */
export const LOWEST_POINT = "Lowest point at 0, minus 4";

const DEVICE = "This device";
const NOTHING: RequestState = { kind: "idle" };
const UNREACHABLE: RequestState = {
  kind: "error",
  message:
    "Natural voices cannot be reached right now, so this device's own voice reads the sample.",
};
const NOT_PLAYED: RequestState = {
  kind: "error",
  message: "The sample could not play. Check the volume and try again.",
};

/** The sample that was asked for last. */
export interface Sample {
  /** The button that asked for it: "language", "choice" or the name of a voice. */
  at: string;
  /** "over" stays only when there is something to know about how it ended. */
  phase: "getting" | "playing" | "over";
  /** Who really reads it. */
  reader: string;
  /** The sentence as it is read, and the language it is written in. */
  text: string;
  written: SpeechLanguage;
  status: RequestState;
}

/** The sounds and the screen. The page brings the real ones. */
export interface SampleOutput {
  /** Play a sound file. Resolves when it ends: false if it was cut off or could not play. */
  play(url: string): Promise<boolean>;
  /** Read a sentence with the device's own voice. Resolves like `play`. */
  speak(
    text: string,
    lang: string,
    voice: SpeechSynthesisVoice | null,
  ): Promise<boolean>;
  silence(): void;
  show(sample: Sample | null): void;
}

/**
 * One player for every sample on the page (Motion Guide, "Voice settings"): a new sample ends the
 * last one. Every sample has its own number, so one that was stopped or replaced says and shows
 * nothing more, whatever its sound does afterwards.
 */
export class SamplePlayer {
  private run = 0;
  private busy = false;

  constructor(private readonly out: SampleOutput) {}

  /** A natural voice, or this device's own voice when the natural ones cannot be reached. */
  async natural(
    at: string,
    voice: string,
    ask: () => Promise<{
      text?: string;
      audioUrl?: string | null;
    } | null>,
  ): Promise<void> {
    const me = this.begin();
    const sample = {
      at,
      reader: voice,
      text: NATURAL.sample,
      written: "en",
    } as const;
    this.out.show({
      ...sample,
      phase: "getting",
      status: { kind: "pending", label: `Getting a sample of ${voice}` },
    });
    const answer = await ask();
    if (me !== this.run) return;
    const text = answer?.text ?? NATURAL.sample;
    const url = answer?.audioUrl;
    if (url)
      await this.read(me, { ...sample, text }, NOTHING, () =>
        this.out.play(url),
      );
    else
      await this.read(
        me,
        { ...sample, reader: DEVICE, text },
        UNREACHABLE,
        () => this.out.speak(text, "en-US", null),
      );
  }

  /** A sentence in this device's own voice. */
  async device(at: string, sample: DeviceSample): Promise<void> {
    const { text, written, lang, voice, note } = sample;
    await this.read(
      this.begin(),
      { at, reader: DEVICE, text, written },
      note ? { kind: "empty", reason: note } : NOTHING,
      () => this.out.speak(text, lang, voice),
    );
  }

  /** End the sample, or clear what is left to say about the last one. */
  stop(): void {
    if (this.busy) this.out.silence();
    this.busy = false;
    this.run++;
    this.out.show(null);
  }

  private begin(): number {
    if (this.busy) this.out.silence();
    this.busy = true;
    return ++this.run;
  }

  private async read(
    me: number,
    sample: Omit<Sample, "phase" | "status">,
    status: RequestState,
    sound: () => Promise<boolean>,
  ): Promise<void> {
    this.out.show({ ...sample, phase: "playing", status });
    const played = await sound();
    if (me !== this.run) return;
    this.busy = false;
    const end = played ? status : NOT_PLAYED;
    this.out.show(
      end === NOTHING ? null : { ...sample, phase: "over", status: end },
    );
  }
}

export interface DeviceSample {
  text: string;
  written: SpeechLanguage;
  lang: string;
  voice: SpeechSynthesisVoice | null;
  /** Set when the device cannot do what was asked. */
  note: string | null;
}

/** The sample in the chosen language, as this device will really read it. */
export function languageSample(language: SpeechLanguage): DeviceSample {
  const { text, spokenText, lang, voice, code } = speechFor(
    LOWEST_POINT,
    language,
  );
  if (language === "en" || voice)
    return { text, written: code, lang, voice, note: null };
  const { name } = SPEECH_LANGUAGES.find((l) => l.id === language)!;
  return {
    text: spokenText,
    written: "en",
    lang,
    voice,
    note: `This device has no ${name} voice, so it reads English. A screen reader gets the ${name} words.`,
  };
}
