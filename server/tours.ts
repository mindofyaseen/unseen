import "server-only";
import { createHash } from "node:crypto";
import { PollyClient, SynthesizeSpeechCommand } from "@aws-sdk/client-polly";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { TourStep } from "@unseen/engine";
import { mediaBucket, region, s3Client } from "./aws";
import { LIMITS, hit } from "./guard";

/**
 * Guided audio tours narrated by Amazon Polly neural voices (ADR-009).
 *
 * Each step's audio is stored in S3 under a hash of engine, voice, speed and text, so any text is
 * synthesised once and then served from S3 for ever (near zero cost). New syntheses count against
 * a global daily budget; when it is spent, or Polly is slow or down, a step comes back without
 * audio and the player speaks it with the browser voice instead. A tour never fails.
 */

export const VOICES = ["Joanna", "Matthew", "Ruth", "Stephen"] as const;
export type Voice = (typeof VOICES)[number];
export const SPEEDS = { normal: "100%", slow: "85%" } as const;
export type Speed = keyof typeof SPEEDS;

const ENGINE = "neural";
const STEP_TIMEOUT_MS = 8_000;
const TOUR_DEADLINE_MS = 20_000;
const CONCURRENCY = 4;
const URL_TTL_SEC = 3_600;

let polly: PollyClient | undefined;
const pollyClient = () => (polly ??= new PollyClient({ region: region(), maxAttempts: 2 }));

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** SSML for one step: plain text, escaped, at the chosen speed. */
export const ssmlFor = (text: string, speed: Speed) => `<speak><prosody rate="${SPEEDS[speed]}">${xml(text)}</prosody></speak>`;

/** Content address of one narrated step. */
export const audioKey = (text: string, voice: Voice, speed: Speed) =>
  `tours/${createHash("sha256").update(`${ENGINE}|${voice}|${speed}|${text}`).digest("hex")}.mp3`;

async function exists(key: string): Promise<boolean> {
  try {
    await s3Client().send(new HeadObjectCommand({ Bucket: mediaBucket(), Key: key }));
    return true;
  } catch {
    return false;
  }
}

/** Make sure the audio for one step is in S3. Returns false when it could not be made. */
async function ensureAudio(text: string, voice: Voice, speed: Speed): Promise<{ key: string; made: boolean } | null> {
  const key = audioKey(text, voice, speed);
  if (await exists(key)) return { key, made: false };
  const { allowed } = await hit("global", LIMITS.pollyDaily);
  if (!allowed) {
    console.warn(JSON.stringify({ msg: "polly daily budget reached" }));
    return null;
  }
  const t0 = Date.now();
  const res = await pollyClient().send(
    new SynthesizeSpeechCommand({ Engine: ENGINE, OutputFormat: "mp3", SampleRate: "24000", TextType: "ssml", Text: ssmlFor(text, speed), VoiceId: voice }),
  );
  const bytes = await res.AudioStream!.transformToByteArray();
  await s3Client().send(
    new PutObjectCommand({ Bucket: mediaBucket(), Key: key, Body: bytes, ContentType: "audio/mpeg", CacheControl: "public, max-age=31536000, immutable" }),
  );
  console.log(JSON.stringify({ msg: "polly synthesized", voice, speed, chars: text.length, bytes: bytes.length, latencyMs: Date.now() - t0 }));
  return { key, made: true };
}

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

export interface NarratedStep extends TourStep {
  /** Presigned URL of the Polly audio, or null: speak this step with the browser voice. */
  audioUrl: string | null;
}

export async function narrate(steps: TourStep[], voice: Voice, speed: Speed): Promise<{ steps: NarratedStep[]; made: number }> {
  const deadline = Date.now() + TOUR_DEADLINE_MS;
  const out: NarratedStep[] = steps.map((s) => ({ ...s, audioUrl: null }));
  let made = 0;
  for (let i = 0; i < steps.length; i += CONCURRENCY) {
    if (Date.now() > deadline) break;
    await Promise.all(
      steps.slice(i, i + CONCURRENCY).map(async (step, j) => {
        try {
          const result = await withTimeout(ensureAudio(step.text, voice, speed), STEP_TIMEOUT_MS);
          if (!result) return;
          if (result.made) made++;
          out[i + j]!.audioUrl = await getSignedUrl(s3Client(), new GetObjectCommand({ Bucket: mediaBucket(), Key: result.key }), { expiresIn: URL_TTL_SEC });
        } catch (error) {
          console.error(JSON.stringify({ msg: "polly step failed", error: String(error) }));
        }
      }),
    );
  }
  return { steps: out, made };
}
