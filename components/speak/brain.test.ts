import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceAction } from "@unseen/engine";
import { initialContext, type BrainContext } from "@/core/v2/voiceBrain";
import {
  BRAIN_ACTION_EVENT,
  BRAIN_WAIT_MS,
  runBrainAction,
  type BrainOffer,
} from "./actions";
import {
  BRAIN_EVENT,
  brainContext,
  brainNavigated,
  listenForBrainEvents,
  reportBrain,
  resetBrain,
  routeOfPath,
} from "./brain";
import { understand, type Reply } from "./understand";

const use = (context?: BrainContext) => ({
  resolveTopic: () => null,
  isTopic: () => false,
  memory: { topics: [] },
  language: "en" as const,
  ask: vi.fn<(body: Record<string, unknown>) => Promise<Reply | null>>(async () => null),
  ...(context ? { context } : {}),
});
const reading: BrainContext = { ...initialContext("book"), document: { id: "doc1", blockIndex: 3, charOffset: 0, kind: "pdf" } };

describe("understand with the voice brain", () => {
  it("runs a tier 1 page action without the server", async () => {
    const u = use(reading);
    expect(await understand(["resume reading"], u)).toEqual({ words: "resume reading", from: "command", brain: { kind: "reader", op: "resume_reading" } });
    expect(u.ask).not.toHaveBeenCalled();
  });
  it("speaks a tier 0 reply when the context cannot do it", async () => {
    const u = use(initialContext());
    const got = await understand(["resume reading"], u);
    expect(got.from).toBe("none");
    expect(got.say).toMatch(/No document is open/);
    expect(got.brain).toBeUndefined();
    expect(u.ask).not.toHaveBeenCalled();
  });
  it("keeps every old command and the assistant path unchanged", async () => {
    const u = use(initialContext());
    expect(await understand(["next point"], u)).toEqual({ words: "next point", from: "command", action: { kind: "command", command: { type: "nextLandmark" } } as VoiceAction });
    expect((await understand(["purple bananas dancing"], u)).from).toBe("none");
    expect(u.ask).toHaveBeenCalledTimes(1);
    // "continue" is still the lesson memory question when no document is open.
    await understand(["continue"], u);
    expect(u.ask).toHaveBeenCalledTimes(2);
  });
  it("without a context it behaves as before", async () => {
    const u = use();
    expect((await understand(["resume reading"], u)).brain).toBeUndefined();
    expect(u.ask).toHaveBeenCalled();
  });
});

describe("the session context", () => {
  let target: EventTarget;
  beforeEach(() => {
    resetBrain();
    target = new EventTarget();
    vi.stubGlobal("addEventListener", target.addEventListener.bind(target));
    vi.stubGlobal("removeEventListener", target.removeEventListener.bind(target));
    vi.stubGlobal("dispatchEvent", target.dispatchEvent.bind(target));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("maps paths to voice routes, longest first", () => {
    expect(routeOfPath("/")).toBe("home");
    expect(routeOfPath("/learn/class")).toBe("myclass");
    expect(routeOfPath("/learn/g11-math")).toBe("learn");
    expect(routeOfPath("/v2/lab?x=1")).toBe("layers");
    expect(routeOfPath("/v2/reader")).toBe("reader");
    expect(routeOfPath("/v2/unknown")).toBeNull();
  });
  it("takes page events from the window and follows navigation", () => {
    const stop = listenForBrainEvents();
    reportBrain({ type: "open_playground", graphId: "g1", nodes: 2 });
    dispatchEvent(new CustomEvent(BRAIN_EVENT, { detail: { type: "open_document", id: "d1", kind: "pdf" } }));
    reportBrain({ type: "read_position", blockIndex: 4, charOffset: 10 });
    expect(brainContext().document).toEqual({ id: "d1", blockIndex: 4, charOffset: 10, kind: "pdf" });
    brainNavigated("/v2/scratchpad");
    expect(brainContext().playground).toBeUndefined();
    expect(brainContext().document?.id).toBe("d1");
    brainNavigated("/explore");
    expect(brainContext().page).toBe("explore");
    stop();
    reportBrain({ type: "close_document" });
    expect(brainContext().document?.id).toBe("d1");
  });

  it("a page that takes the action answers, at once or a moment later", async () => {
    const go = vi.fn();
    target.addEventListener(BRAIN_ACTION_EVENT, (e) => {
      (e as CustomEvent<BrainOffer>).detail.say = "Reading on.";
      e.preventDefault();
    });
    expect(await runBrainAction({ kind: "reader", op: "resume_reading" }, go, "/v2/reader")).toBe("Reading on.");
    target = new EventTarget();
    vi.stubGlobal("dispatchEvent", target.dispatchEvent.bind(target));
    target.addEventListener(BRAIN_ACTION_EVENT, (e) => {
      const offer = (e as CustomEvent<BrainOffer>).detail;
      setTimeout(() => offer.take(), 50);
    });
    expect(await runBrainAction({ kind: "scratchpad", op: "undo" }, go, "/x")).toBe("");
    expect(go).not.toHaveBeenCalled();
  });
  it("with no page listening it opens the owning page after the wait", async () => {
    vi.useFakeTimers();
    const go = vi.fn();
    const said = runBrainAction({ kind: "playground", op: "run_simulation" }, go, "/");
    vi.advanceTimersByTime(BRAIN_WAIT_MS - 1);
    expect(go).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(await said).toBe("That works on the cloud playground. Opening it now. Say it again there.");
    expect(go).toHaveBeenCalledWith("/v2/cloud");
    const again = runBrainAction({ kind: "reader", op: "next_block" }, go, "/v2/reader/");
    vi.advanceTimersByTime(BRAIN_WAIT_MS);
    expect(await again).toMatch(/^The reader page is still getting ready/);
    expect(go).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
