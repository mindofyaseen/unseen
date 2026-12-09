import "server-only";
import { createHash } from "node:crypto";
import { PollyClient, SynthesizeSpeechCommand } from "@aws-sdk/client-polly";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { parsePollyMarks, resolveVoice, ssmlFor, type ResolvedVoice, type TourStep, type VoiceChoice } from "@unseen/engine";
import { mediaBucket, region, s3Client } from "./aws";
import { LIMITS, hit } from "./guard";

/**
 * Natural narration with Amazon Polly (ADR-009, ADR-021): tours, voice samples and tutor answers.
 *
 * Audio is stored in S3 under a hash of engine, voice and the final SSML, so any text in any voice
 * and style is synthesised once and then served from S3. New syntheses count against a global
 * daily cap; when it is spent, or Polly is slow or down, the caller gets no audio and the browser
 * voice speaks instead. Callers pass only text the server trusts (never raw client text).
 *
 * Speech marks (ADR-024): for engines that support them (not generative) a JSON file of word and
 * sentence timings sits next to the MP3, with offsets on the plain text.
 */

const STEP_TIMEOUT_MS = 8_000;
const TOUR_DEADLINE_MS = 20_000;
const CONCURRENCY = 4;
const URL_TTL_SEC = 3_600;

let polly: PollyClient | undefined;
const pollyClient = () => (polly ??= new PollyClient({ region: region(), maxAttempts: 2 }));

/** Content address of one spoken text in one resolved voice. */
export function audioKey(text: string, r: ResolvedVoice): string {
  return `speech/${createHash("sha256").update(`${r.engine}|${r.voice.id}|${ssmlFor(text, r)}`).digest("hex")}.mp3`;
}

async function exists(key: string): Promise<boolean> {
  try {
    await s3Client().send(new HeadObjectCommand({ Bucket: mediaBucket(), Key: key }));
    return true;
  } catch {
    return false;
  }
}

/** Polly gives speech marks for standard, neural and long-form voices, not generative ones. */
export const hasExactMarks = (r: ResolvedVoice) => r.engine !== "generative";

const marksKey = (audio: string) => audio.replace(/\.mp3$/, ".marks.json");

/** Store word and sentence marks next to the audio. A failure only means no marks. */
async function ensureMarks(text: string, r: ResolvedVoice, audio: string): Promise<string | null> {
  const key = marksKey(audio);
  if (await exists(key)) return key;
  try {
    const res = await pollyClient().send(
      new SynthesizeSpeechCommand({ Engine: r.engine, OutputFormat: "json", SpeechMarkTypes: ["sentence", "word"], TextType: "ssml", Text: ssmlFor(text, r), VoiceId: r.voice.id as never }),
    );
    const marks = parsePollyMarks(await res.AudioStream!.transformToString(), text);
    await s3Client().send(
      new PutObjectCommand({ Bucket: mediaBucket(), Key: key, Body: JSON.stringify(marks), ContentType: "application/json", CacheControl: "public, max-age=31536000, immutable" }),
    );
    return key;
  } catch (error) {
    console.error(JSON.stringify({ msg: "polly marks failed", voice: r.voice.id, error: String(error).slice(0, 200) }));
    return null;
  }
}

/** Make sure the audio is in S3. Returns null when it could not be made (cap reached). */
async function ensureAudio(text: string, r: ResolvedVoice): Promise<{ key: string; made: boolean } | null> {
  const key = audioKey(text, r);
  if (await exists(key)) return { key, made: false };
  const { allowed } = await hit("global", LIMITS.pollyDaily);
  if (!allowed) {
    console.warn(JSON.stringify({ msg: "polly daily budget reached" }));
    return null;
  }
  const t0 = Date.now();
  const res = await pollyClient().send(
    new SynthesizeSpeechCommand({ Engine: r.engine, OutputFormat: "mp3", SampleRate: "24000", TextType: "ssml", Text: ssmlFor(text, r), VoiceId: r.voice.id as never }),
  );
  const bytes = await res.AudioStream!.transformToByteArray();
  await s3Client().send(
    new PutObjectCommand({ Bucket: mediaBucket(), Key: key, Body: bytes, ContentType: "audio/mpeg", CacheControl: "public, max-age=31536000, immutable" }),
  );
  console.log(JSON.stringify({ msg: "polly synthesized", voice: r.voice.id, engine: r.engine, style: r.style.id, rate: r.rate, chars: text.length, bytes: bytes.length, latencyMs: Date.now() - t0 }));
  return { key, made: true };
}

const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

const sign = (key: string) => getSignedUrl(s3Client(), new GetObjectCommand({ Bucket: mediaBucket(), Key: key }), { expiresIn: URL_TTL_SEC });

/**
 * A presigned URL for the text in the chosen voice, or null (speak it with the browser voice).
 * With `marks`, also a URL of its speech marks when the engine has them (null for generative voices).
 */
export async function speakUrl(
  text: string,
  choice: Partial<VoiceChoice>,
  timeoutMs = STEP_TIMEOUT_MS,
  opts: { marks?: boolean } = {},
): Promise<{ url: string; made: boolean; marksUrl: string | null } | null> {
  try {
    const r = resolveVoice(choice);
    const result = await withTimeout(
      (async () => {
        const audio = await ensureAudio(text, r);
        if (!audio) return null;
        const marks = opts.marks && hasExactMarks(r) ? await ensureMarks(text, r, audio.key) : null;
        return { ...audio, marks };
      })(),
      timeoutMs,
    );
    if (!result) return null;
    return { url: await sign(result.key), made: result.made, marksUrl: result.marks ? await sign(result.marks) : null };
  } catch (error) {
    console.error(JSON.stringify({ msg: "polly speech failed", error: String(error).slice(0, 200) }));
    return null;
  }
}

export interface NarratedStep extends TourStep {
  /** Presigned URL of the Polly audio, or null: speak this step with the browser voice. */
  audioUrl: string | null;
  /** Presigned URL of exact speech marks (JSON array of SpeechMark), or null: use estimateWordMarks. */
  marksUrl: string | null;
}

export async function narrate(steps: TourStep[], choice: Partial<VoiceChoice>): Promise<{ steps: NarratedStep[]; made: number }> {
  const deadline = Date.now() + TOUR_DEADLINE_MS;
  const out: NarratedStep[] = steps.map((s) => ({ ...s, audioUrl: null, marksUrl: null }));
  let made = 0;
  for (let i = 0; i < steps.length; i += CONCURRENCY) {
    if (Date.now() > deadline) break;
    await Promise.all(
      steps.slice(i, i + CONCURRENCY).map(async (step, j) => {
        const r = await speakUrl(step.text, choice, STEP_TIMEOUT_MS, { marks: true });
        if (!r) return;
        if (r.made) made++;
        out[i + j]!.audioUrl = r.url;
        out[i + j]!.marksUrl = r.marksUrl;
      }),
    );
  }
  return { steps: out, made };
}
