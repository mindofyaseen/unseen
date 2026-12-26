import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const s3 = vi.fn();
vi.mock("./aws", () => ({ QUICK_CALLS: {}, region: () => "us-east-1", mediaBucket: () => "bucket", s3Client: () => ({ send: s3 }) }));
const synthesize = vi.fn();
vi.mock("@aws-sdk/client-polly", () => ({
  PollyClient: class {
    send = synthesize;
  },
  SynthesizeSpeechCommand: class {
    constructor(public input: { OutputFormat: string }) {}
  },
}));
vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl: async (_: unknown, command: { input: { Key: string } }) => `https://s3/${command.input.Key}` }));
const hit = vi.fn();
vi.mock("./guard", async (orig) => ({ ...(await orig<typeof import("./guard")>()), hit }));
const countImpact = vi.fn();
vi.mock("./impact", () => ({ countImpact }));
vi.mock("./db", () => ({ query: vi.fn() }));

type Speech = typeof import("./speech");
let speech: Speech;
const stored = new Set<string>();
const NEURAL = { voice: "Ruth", style: "newsreader" as const };
const fault = (status: number) => Object.assign(new Error("s3"), { $metadata: { httpStatusCode: status } });
const calls = (name: string) => s3.mock.calls.filter(([c]) => c.constructor.name === name);

beforeEach(async () => {
  vi.resetModules();
  speech = await import("./speech");
  stored.clear();
  s3.mockReset().mockImplementation(async (c: { constructor: { name: string }; input: { Key: string } }) => {
    if (c.constructor.name === "HeadObjectCommand" && !stored.has(c.input.Key)) throw fault(404);
    if (c.constructor.name === "PutObjectCommand") stored.add(c.input.Key);
    if (c.constructor.name === "ListObjectsV2Command") return { Contents: [...stored].map((Key) => ({ Key })) };
    return {};
  });
  synthesize.mockReset().mockImplementation(async () => ({ AudioStream: { transformToByteArray: async () => new Uint8Array([1]), transformToString: async () => "" } }));
  hit.mockReset().mockResolvedValue({ allowed: true });
  countImpact.mockReset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("speakUrl", () => {
  it("makes a sentence once, however many ask for it", async () => {
    const all = await Promise.all(Array.from({ length: 30 }, () => speech.speakUrl("Hello.", { voice: "Ruth" })));
    expect(new Set(all.map((r) => r!.url)).size).toBe(1);
    expect(synthesize).toHaveBeenCalledOnce();
    expect(countImpact).toHaveBeenCalledOnce();
    s3.mockClear();
    expect(await speech.speakUrl("Hello.", { voice: "Ruth" })).toMatchObject({ made: false });
    expect(s3).not.toHaveBeenCalled();
  });

  it("does not pay for a new recording because S3 has a fault", async () => {
    s3.mockRejectedValue(fault(503));
    expect(await speech.speakUrl("Hello.", { voice: "Ruth" })).toBeNull();
    expect(synthesize).not.toHaveBeenCalled();
  });

  it("stops at the daily cap", async () => {
    hit.mockResolvedValue({ allowed: false });
    expect(await speech.speakUrl("Hello.", { voice: "Ruth" })).toBeNull();
    expect(synthesize).not.toHaveBeenCalled();
  });

  it("keeps a student's own answer apart, where it is deleted after a day", async () => {
    const own = await speech.speakUrl("Your answer.", { voice: "Ruth" }, { keep: false });
    expect(own!.url).toMatch(/^https:\/\/s3\/tmp\/speech\/[0-9a-f]{64}\.mp3$/);
    expect((await speech.speakUrl("Your answer.", { voice: "Ruth" }))!.url).toMatch(/^https:\/\/s3\/speech\//);
  });

  it("does not start without time, and gives up when the caller's time is over", async () => {
    expect(await speech.speakUrl("Hello.", { voice: "Ruth" }, { within: 100 })).toBeNull();
    expect(s3).not.toHaveBeenCalled();
    vi.useFakeTimers();
    synthesize.mockReturnValue(new Promise(() => {}));
    const late = speech.speakUrl("Hello.", { voice: "Ruth" }, { within: 2_000 });
    await vi.advanceTimersByTimeAsync(2_001);
    expect(await late).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("counts the speech marks as a paid request too, and speaks without them when they fail", async () => {
    const r = await speech.speakUrl("Hello.", { ...NEURAL, voice: "Joanna" }, { marks: true });
    expect(r!.marksUrl).toMatch(/\.marks\.json$/);
    expect(hit).toHaveBeenCalledTimes(2);
    synthesize.mockImplementation(async (c: { input: { OutputFormat: string } }) => {
      if (c.input.OutputFormat === "json") throw new Error("no marks");
      return { AudioStream: { transformToByteArray: async () => new Uint8Array([1]) } };
    });
    expect(await speech.speakUrl("Other.", { ...NEURAL, voice: "Joanna" }, { marks: true })).toMatchObject({ made: true, marksUrl: null });
  });
});

describe("narrate", () => {
  const steps = Array.from({ length: 12 }, (_, i) => ({ text: `Step ${i}.` }));

  it("keeps the order of the steps and makes several at a time", async () => {
    let now = 0;
    let most = 0;
    synthesize.mockImplementation(async () => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 5));
      now--;
      return { AudioStream: { transformToByteArray: async () => new Uint8Array([1]) } };
    });
    const r = await speech.narrate(steps, { voice: "Ruth" });
    expect(r.made).toBe(12);
    expect(r.steps.map((s) => s.text)).toEqual(steps.map((s) => s.text));
    expect(new Set(r.steps.map((s) => s.audioUrl)).size).toBe(12);
    expect(most).toBe(5);
  });

  it("answers within its 20 seconds even when Polly hangs", async () => {
    vi.useFakeTimers();
    synthesize.mockReturnValue(new Promise(() => {}));
    let done = 0;
    const started = Date.now();
    void speech.narrate(steps, { voice: "Ruth" }).then(() => (done = Date.now() - started));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(done).toBeGreaterThan(0);
    expect(done).toBeLessThanOrEqual(20_000);
  });
});

describe("what is stored already", () => {
  it("is learnt from one listing", async () => {
    await speech.speakUrl("Known.", { voice: "Ruth" });
    vi.resetModules();
    const next = await import("./speech");
    expect(next.hasAudio("Known.", { voice: "Ruth" })).toBe(false);
    await next.learnStored(Date.now() + 1000);
    expect(next.hasAudio("Known.", { voice: "Ruth" })).toBe(true);
    expect(next.hasAudio("Unknown.", { voice: "Ruth" })).toBe(false);
    expect(calls("ListObjectsV2Command")).toHaveLength(1);
  });
});
