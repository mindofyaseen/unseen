import { describe, expect, it, vi } from "vitest";
import { understand, type Reply } from "./understand";

const use = (reply: Reply | null = null) => ({
  resolveTopic: (p: string) =>
    /hyperbola/.test(p)
      ? { id: "g11-math-hyperbola", title: "Hyperbolas" }
      : null,
  isTopic: (id: string) => id === "g11-math-hyperbola",
  memory: { topics: ["g11-math-hyperbola"] },
  language: "en" as const,
  ask: vi.fn<(body: Record<string, unknown>) => Promise<Reply | null>>(
    async () => reply,
  ),
});

describe("understanding a phrase", () => {
  it("runs a known command without the server, from whichever guess the grammar knows", async () => {
    const u = use();
    expect(await understand(["neck point", "next point"], u)).toEqual({
      words: "next point",
      from: "command",
      action: { kind: "command", command: { type: "nextLandmark" } },
    });
    expect(await understand(["teach me hyperbola"], u)).toMatchObject({
      from: "command",
      action: { kind: "openTopic", topic: "g11-math-hyperbola" },
    });
    expect(u.ask).not.toHaveBeenCalled();
  });

  it("gives a question to the tutor of the page", async () => {
    expect(await understand(["what is the lowest point"], use())).toMatchObject(
      {
        from: "tutor",
        action: { kind: "askTutor" },
      },
    );
  });

  it("asks the assistant about anything else, with the lessons remembered here", async () => {
    const u = use({
      status: 200,
      body: {
        say: "Picking up where you left off.",
        via: "grammar",
        action: {
          kind: "openTopic",
          topic: "g11-math-hyperbola",
          title: "Hyperbolas",
        },
      },
    });
    const r = await understand(["continue where I left off"], u);
    expect(r).toMatchObject({
      from: "command",
      say: "Picking up where you left off.",
    });
    expect(u.ask).toHaveBeenCalledExactlyOnceWith({
      text: "continue where I left off",
      memory: { topics: ["g11-math-hyperbola"] },
      language: "en",
    });
  });

  it("never runs an action that is not on the list", async () => {
    const r = await understand(
      ["fetch my weekly report from there"],
      use({
        status: 200,
        body: {
          say: "Opening it.",
          via: "model",
          action: { kind: "openTopic", topic: "not-a-topic", title: "X" },
        },
      }),
    );
    expect(r.action).toBeUndefined();
    expect(r).toMatchObject({ from: "assistant", say: "Opening it." });
  });

  it("says plainly why the assistant did not answer", async () => {
    const odd = ["fetch my weekly report from there"];
    expect((await understand(odd, use(null))).say).toMatch(/no connection/);
    const busy = { status: 429, body: {}, retryAfter: "700" };
    expect((await understand(odd, use(busy))).say).toMatch(/in 12 minutes/);
    expect((await understand(odd, use({ status: 503, body: {} }))).say).toMatch(
      /not available/,
    );
  });
});
