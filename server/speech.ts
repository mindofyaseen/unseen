import "server-only";
import { createHash } from "node:crypto";
import { PollyClient, SynthesizeSpeechCommand, type SynthesizeSpeechCommandInput } from "@aws-sdk/client-polly";
import { GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { parsePollyMarks, resolveVoice, ssmlFor, type ResolvedVoice, type TourStep, type VoiceChoice } from "@unseen/engine";
import { QUICK_CALLS, mediaBucket, region, s3Client } from "./aws";
import { ApiError, describe } from "./errors";
import { LIMITS, hit } from "./guard";
import { countImpact } from "./impact";
import { isMissing } from "./media";
import { logLine } from "./log";

/**
 * Natural narration with Amazon Polly (ADR-009, ADR-021): tours, voice samples, page summaries and answers.
 *
 * Audio is stored in S3 under a hash of engine, voice and the final SSML, so any text in any voice
 * and style is made once and then served from S3. Paid requests count against a global daily cap;
 * when it is spent, or Polly is slow or down, the caller gets no audio and the browser voice speaks
 * instead. Callers pass only text the server trusts (never raw client text).
 *
 * An answer of the tutor or the assistant is part of a student's own conversation, so it is not kept:
 * it goes under tmp/, which S3 empties after a day.
 *
 * Speech marks (ADR-024): for engines that support them (not generative) a JSON file of word and
 * sentence timings sits next to the MP3, with offsets on the plain text.
 */

/** Polly takes 0.7 seconds for a step, 5 at most on real logs. */
const STEP_MS = 8_000;
const TOUR_MS = 20_000;
/** Steps of a tour made at the same time. Polly allows 8 requests a second for generative voices. */
const LANES = 5;
const URL_TTL_SEC = 3_600;

let polly: PollyClient | undefined;
const pollyClient = () => (polly ??= new PollyClient({ region: region(), ...QUICK_CALLS }));

/** Content address of one spoken text in one resolved voice. */
export function audioKey(text: string, r: ResolvedVoice, keep = true): string {
  const hash = createHash("sha256").update(`${r.engine}|${r.voice.id}|${ssmlFor(text, r)}`).digest("hex");
  return `${keep ? "" : "tmp/"}speech/${hash}.mp3`;
}

const marksKey = (audio: string) => audio.replace(/\.mp3$/, ".marks.json");

/** Polly gives speech marks for standard, neural and long-form voices, not generative ones. */
export const hasExactMarks = (r: ResolvedVoice) => r.engine !== "generative";

/* ---------------------------------------------------------------- what is stored */

/** Files seen in S3 or just made. They never change, but S3 deletes old ones, so each is trusted for an hour. */
const seen = new Map<string, number>();
const SEEN_MS = 3_600_000;
const MAX_SEEN = 10_000;

function remember(key: string): void {
  seen.delete(key);
  if (seen.size >= MAX_SEEN) seen.delete(seen.keys().next().value!);
  seen.set(key, Date.now() + SEEN_MS);
}
const isSeen = (key: string) => (seen.get(key) ?? 0) > Date.now();

/** Only a 404 means that a file is not there. Any other fault must not be paid for with a new recording. */
async function isStored(key: string): Promise<boolean> {
  if (isSeen(key)) return true;
  try {
    await s3Client().send(new HeadObjectCommand({ Bucket: mediaBucket(), Key: key }));
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
  remember(key);
  return true;
}

/** Remembers every stored recording with one listing for each thousand, so that hasAudio() answers without a request. */
export async function learnStored(until: number): Promise<void> {
  let next: string | undefined;
  do {
    const page = await s3Client().send(new ListObjectsV2Command({ Bucket: mediaBucket(), Prefix: "speech/", ContinuationToken: next }));
    for (const o of page.Contents ?? []) if (o.Key) remember(o.Key);
    next = page.NextContinuationToken;
  } while (next && Date.now() < until);
}

/** True when everything for this text is known to be stored. */
export function hasAudio(text: string, choice: Partial<VoiceChoice>): boolean {
  const r = resolveVoice(choice);
  const key = audioKey(text, r);
  return isSeen(key) && (!hasExactMarks(r) || isSeen(marksKey(key)));
}

/* ---------------------------------------------------------------- recording */

type Outcome = "stored" | "made" | "refused";
const running = new Map<string, Promise<Outcome>>();

/** The file under a key, made when it is not there. A class that asks for the same words at once shares one recording. */
function ensure(key: string, record: () => Promise<{ body: Uint8Array | string; type: string }>): Promise<Outcome> {
  const work = async (): Promise<Outcome> => {
    if (await isStored(key)) return "stored";
    const { allowed } = await hit("global", LIMITS.pollyDaily);
    if (!allowed) {
      console.warn(logLine({ msg: "polly daily budget reached" }));
      return "refused";
    }
    const { body, type } = await record();
    await s3Client().send(new PutObjectCommand({ Bucket: mediaBucket(), Key: key, Body: body, ContentType: type, CacheControl: "public, max-age=31536000, immutable" }));
    remember(key);
    return "made";
  };
  let job = running.get(key);
  if (!job) {
    job = work().finally(() => running.delete(key));
    running.set(key, job);
  }
  return job;
}

const synthesize = (text: string, r: ResolvedVoice, output: Pick<SynthesizeSpeechCommandInput, "OutputFormat" | "SampleRate" | "SpeechMarkTypes">) =>
  pollyClient().send(new SynthesizeSpeechCommand({ Engine: r.engine, TextType: "ssml", Text: ssmlFor(text, r), VoiceId: r.voice.id as never, ...output }));

const ensureAudio = (key: string, text: string, r: ResolvedVoice) =>
  ensure(key, async () => {
    const started = Date.now();
    const res = await synthesize(text, r, { OutputFormat: "mp3", SampleRate: "24000" });
    const body = await res.AudioStream!.transformToByteArray();
    console.log(logLine({ msg: "polly synthesized", voice: r.voice.id, engine: r.engine, style: r.style.id, rate: r.rate, chars: text.length, bytes: body.length, latencyMs: Date.now() - started }));
    await countImpact("narration_made");
    return { body, type: "audio/mpeg" };
  });

/** Word and sentence marks next to the audio. A failure only means no marks. */
const ensureMarks = (key: string, text: string, r: ResolvedVoice): Promise<Outcome> =>
  ensure(key, async () => {
    const res = await synthesize(text, r, { OutputFormat: "json", SpeechMarkTypes: ["sentence", "word"] });
    return { body: JSON.stringify(parsePollyMarks(await res.AudioStream!.transformToString(), text)), type: "application/json" };
  }).catch((error: unknown) => {
    console.error(logLine({ msg: "polly marks failed", voice: r.voice.id, ...describe(error) }));
    return "refused";
  });

const sign = (key: string) => getSignedUrl(s3Client(), new GetObjectCommand({ Bucket: mediaBucket(), Key: key }), { expiresIn: URL_TTL_SEC });

export interface SpeakOptions {
  /** Milliseconds the caller can wait. */
  within?: number;
  /** Also a URL of the speech marks, when the engine has them. */
  marks?: boolean;
  /** False for words that belong to one student: the recording is deleted after a day. */
  keep?: boolean;
}

/** A presigned URL for the text in the chosen voice, or null: speak it with the browser voice. */
export async function speakUrl(text: string, choice: Partial<VoiceChoice>, { within = STEP_MS, marks = false, keep = true }: SpeakOptions = {}): Promise<{ url: string; made: boolean; marksUrl: string | null } | null> {
  if (within < 500) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = resolveVoice(choice);
    const key = audioKey(text, r, keep);
    const late = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), within)));
    const files = Promise.all([ensureAudio(key, text, r), marks && hasExactMarks(r) ? ensureMarks(marksKey(key), text, r) : "refused"]);
    const done = await Promise.race([files, late]);
    if (!done || done[0] === "refused") return null;
    const [url, marksUrl] = await Promise.all([sign(key), done[1] === "refused" ? null : sign(marksKey(key))]);
    return { url, made: done[0] === "made", marksUrl };
  } catch (error) {
    if (!(error instanceof ApiError)) console.error(logLine({ msg: "polly speech failed", ...describe(error) }));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------------------------------------------------------- tours */

export interface NarratedStep extends TourStep {
  /** Presigned URL of the Polly audio, or null: speak this step with the browser voice. */
  audioUrl: string | null;
  /** Presigned URL of exact speech marks (JSON array of SpeechMark), or null: use estimateWordMarks. */
  marksUrl: string | null;
}

/** Runs the work for every item, several at a time, in order, until it says stop or the items are done. */
export async function inLanes<T>(items: readonly T[], work: (item: T, index: number) => Promise<boolean>): Promise<boolean> {
  let next = 0;
  let going = true;
  await Promise.all(
    Array.from({ length: Math.min(LANES, items.length) }, async () => {
      while (going && next < items.length) {
        const i = next++;
        if (!(await work(items[i]!, i))) going = false;
      }
    }),
  );
  return going;
}

export async function narrate(steps: TourStep[], choice: Partial<VoiceChoice>): Promise<{ steps: NarratedStep[]; made: number }> {
  const deadline = Date.now() + TOUR_MS;
  const out: NarratedStep[] = steps.map((s) => ({ ...s, audioUrl: null, marksUrl: null }));
  let made = 0;
  await inLanes(steps, async (step, i) => {
    const r = await speakUrl(step.text, choice, { within: Math.min(STEP_MS, deadline - Date.now()), marks: true });
    if (r) {
      out[i]!.audioUrl = r.url;
      out[i]!.marksUrl = r.marksUrl;
      if (r.made) made++;
    }
    return true;
  });
  return { steps: out, made };
}
