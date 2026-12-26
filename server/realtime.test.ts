import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@aws-sdk/credential-provider-node", () => ({ defaultProvider: () => async () => ({ accessKeyId: "a", secretAccessKey: "b" }) }));
const { connectionFor, publish } = await import("./realtime");

const send = vi.spyOn(globalThis, "fetch");
const lost = vi.spyOn(console, "error").mockImplementation(() => {});
const event = { type: "end", version: 3 } as const;

beforeEach(() => {
  process.env.UNSEEN_EVENTS_HTTP = "events.example";
  process.env.UNSEEN_EVENTS_REALTIME = "realtime.example";
  process.env.UNSEEN_EVENTS_API_KEY = "public-key";
  send.mockReset();
  lost.mockClear();
});
afterEach(() => void delete process.env.UNSEEN_EVENTS_HTTP);

describe("class events", () => {
  it("are signed by the server and go to one channel", async () => {
    send.mockResolvedValue(new Response("{}"));
    await publish("abc", event);
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe("https://events.example/event");
    expect(JSON.parse(init!.body as string)).toEqual({ channel: "/class/abc", events: [JSON.stringify(event)] });
    expect((init!.headers as Record<string, string>).authorization).toMatch(/^AWS4-HMAC-SHA256 .*appsync/);
    expect(JSON.stringify(init)).not.toContain("public-key");
  });

  it("get a second try after a fault that passes, and none after a refusal", async () => {
    send.mockRejectedValueOnce(new Error("reset")).mockResolvedValueOnce(new Response("{}"));
    await publish("abc", event);
    expect(send).toHaveBeenCalledTimes(2);
    expect(lost).not.toHaveBeenCalled();
    send.mockReset().mockImplementation(async () => new Response("no", { status: 403 }));
    await publish("abc", event);
    expect(send).toHaveBeenCalledTimes(1);
    expect(lost).toHaveBeenCalledOnce();
  });

  it("never fail the teacher's change", async () => {
    send.mockRejectedValue(new Error("down"));
    await expect(publish("abc", event)).resolves.toBeUndefined();
    delete process.env.UNSEEN_EVENTS_HTTP;
    send.mockClear();
    await publish("abc", event);
    expect(send).not.toHaveBeenCalled();
    expect(connectionFor("abc")).toBeNull();
  });
});
