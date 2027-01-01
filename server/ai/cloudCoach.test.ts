import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ query: vi.fn() }));

const converse = vi.fn();
vi.mock("./converse", () => ({ converseWithFallback: (o: unknown) => converse(o) }));
const guardIn = vi.fn();
const guardOut = vi.fn();
vi.mock("./guardrail", async (orig) => ({ ...(await orig<typeof import("./guardrail")>()), guardInput: (...a: unknown[]) => guardIn(...a), guardOutput: (...a: unknown[]) => guardOut(...a) }));

const { askCoach, buildByWords, explainFix, ideaToPlan, teachBack } = await import("./cloudCoach");
const { MISSIONS, holeOut, RUBRIC, rubricFor } = await import("@/core/v2/cloud/coach");
const { validateGraph } = await import("@/core/v2/cloud/graph");

const pass = (text: string) => ({ intervened: false, blocked: false, text, reasons: [] });
const reply = (input: Record<string, unknown>) => ({
  modelId: "us.amazon.nova-2-lite-v1:0",
  chainIndex: 0,
  costMicros: 40,
  response: { output: { message: { role: "assistant", content: [{ toolUse: { name: "reply", toolUseId: "t", input } }] } } },
});
const deadline = () => Date.now() + 20_000;
const mission = MISSIONS[0]!;

beforeEach(() => {
  converse.mockReset();
  guardIn.mockReset().mockImplementation(async (t: string) => pass(t));
  guardOut.mockReset().mockImplementation(async (t: string) => pass(t));
});

describe("askCoach", () => {
  it("answers from the plan and sets maxTokens", async () => {
    converse.mockResolvedValue(reply({ answer: "The kitchen does the work." }));
    const r = await askCoach({ graph: mission.plan, question: "What does this part do?", history: [], deadline: deadline() });
    expect(r).toMatchObject({ answer: "The kitchen does the work.", outcome: "answered" });
    const req = (converse.mock.calls[0]![0] as { build: (m: string) => { inferenceConfig: { maxTokens: number } } }).build("m");
    expect(req.inferenceConfig.maxTokens).toBe(600);
  });

  it("refuses words the guardrail blocks, with no model call", async () => {
    guardIn.mockResolvedValue({ intervened: true, blocked: true, text: "I cannot help with that.", reasons: [] });
    const r = await askCoach({ graph: mission.plan, question: "bad", history: [], deadline: deadline() });
    expect(r.outcome).toBe("blocked_input");
    expect(converse).not.toHaveBeenCalled();
  });

  it("says it is not sure when the answer is not grounded", async () => {
    converse.mockResolvedValue(reply({ answer: "Made up." }));
    guardOut.mockResolvedValue({ intervened: true, blocked: true, text: "", reasons: ["grounding"] });
    const r = await askCoach({ graph: mission.plan, question: "Why?", history: [], deadline: deadline() });
    expect(r.outcome).toBe("not_grounded");
  });

  it("below hint level 3 replaces an answer that names the missing part with the mission's hint", async () => {
    const { half, removed } = holeOut(mission.plan, mission.holes);
    const name = removed[0]!.service!;
    converse.mockResolvedValue(reply({ answer: `Add ${name} here.` }));
    const r = await askCoach({ graph: half, question: "What is missing?", history: [], missionId: mission.id, rung: 1, deadline: deadline() });
    expect(r).toMatchObject({ outcome: "withheld", answer: mission.hints[0] });
  });
});

describe("ideaToPlan", () => {
  it("a mission needs no model and leaves its holes", async () => {
    const r = await ideaToPlan({ missionId: mission.id, deadline: deadline() });
    expect(converse).not.toHaveBeenCalled();
    expect(r.from).toBe("mission");
    expect(r.half.nodes.length).toBeLessThan(r.full.nodes.length);
    expect(r.missing.length).toBeGreaterThan(0);
  });

  it("keeps a valid plan from the model and holes it", async () => {
    converse.mockResolvedValue(reply({ title: "My plan", nodes: mission.plan.nodes, edges: mission.plan.edges }));
    const r = await ideaToPlan({ idea: "a library of recorded lessons", deadline: deadline() });
    expect(r.from).toBe("ai");
    expect(validateGraph(r.full).ok).toBe(true);
    expect(validateGraph(r.half).ok).toBe(true);
  });

  it("tries one repair, then uses the nearest mission and says so", async () => {
    converse.mockResolvedValue(reply({ title: "x", nodes: [{ id: "a", service: "no-such-service" }], edges: [] }));
    const r = await ideaToPlan({ idea: "a shop that takes orders", deadline: deadline() });
    expect(converse).toHaveBeenCalledTimes(2);
    expect(r).toMatchObject({ from: "mission", outcome: "fallback" });
    expect(r.said).toContain("nearest mission");
  });
});

describe("buildByWords", () => {
  it("applies the steps the playground allows and gives a reason for the rest", async () => {
    converse.mockResolvedValue(reply({ ops: [{ op: "add", service: "no-such-service" }, { op: "rename", id: mission.plan.nodes[0]!.id, label: "Students" }] }));
    const r = await buildByWords({ graph: mission.plan, words: "add a thing and call the visitor students", deadline: deadline() });
    expect(r.refused).toHaveLength(1);
    expect(r.done).toHaveLength(1);
    expect(r.said.length).toBeGreaterThan(0);
  });

  it("with no steps, it says how to ask", async () => {
    converse.mockResolvedValue(reply({ ops: [] }));
    const r = await buildByWords({ graph: mission.plan, words: "hello", deadline: deadline() });
    expect(r.graph).toEqual(mission.plan);
    expect(r.said).toMatch(/add a cache/i);
  });
});

describe("explainFix", () => {
  it("the verdict comes from the playground even when the model fails", async () => {
    converse.mockRejectedValue(new Error("down"));
    const r = await explainFix({ before: mission.plan, after: mission.plan, deadline: deadline() });
    expect(r.outcome).toBe("fallback");
    expect(r.verdict.fixed).toBe(false);
  });
});

describe("teachBack", () => {
  it("keeps only point ids from the rubric", async () => {
    const key = rubricFor("cache" as never)!;
    const ids = RUBRIC[key].points.map((p) => p.id);
    converse.mockResolvedValue(reply({ points: [ids[0], "made-up"], answer: "Good start." }));
    const r = await teachBack({ concept: "cache" as never, words: "it keeps answers close", deadline: deadline() });
    expect(r.shown).toEqual([ids[0]]);
    expect(r.missing).toHaveLength(ids.length - 1);
  });
});

describe("salvage", () => {
  it("drops unknown parts and refused links but keeps a plan with a visitor", async () => {
    const { salvage } = await import("./cloudCoach");
    const plan = { nodes: [...mission.plan.nodes, { id: "ghost", service: "no-such-service" }], edges: [...mission.plan.edges, { from: "ghost", to: mission.plan.nodes[0]!.id }] };
    expect(validateGraph(salvage(plan)).ok).toBe(true);
    expect(validateGraph(salvage({ nodes: [{ id: "a", service: "lambda" }], edges: [] })).ok).toBe(false);
  });
});

describe("plainQuestion", () => {
  it("adds the real name of a part named by its plan id", async () => {
    const { plainQuestion } = await import("./cloudCoach");
    const n = mission.plan.nodes.find((x) => x.service)!;
    expect(plainQuestion(`Why is the ${n.id} here?`, mission.plan)).toContain(" is ");
    expect(plainQuestion("Hello", mission.plan)).toBe("Hello");
  });

  it("matches a part named by its id as a whole word", async () => {
    const { plainQuestion } = await import("./cloudCoach");
    const plan = MISSIONS.find((m) => m.id === "audio-library")!.plan;
    expect(plainQuestion("Why is the shelf in my plan?", plan)).toBe("Why is the shelf in my plan? (Recorded lessons is S3, Stores files of any size and gives each one an address.)");
    expect(plainQuestion("Why is the shelving here?", plan)).toBe("Why is the shelving here?");
  });
});

describe("conceptNotes", () => {
  it("gives the general idea and rubric points of each kind of part, once", async () => {
    const { conceptNotes } = await import("./cloudCoach");
    const plan = MISSIONS.find((m) => m.id === "audio-library")!.plan;
    const notes = conceptNotes(plan);
    expect(notes).toContain("Recorded lessons is file storage.");
    expect(notes).toContain(RUBRIC.storage.points[0]!.text);
    expect(notes).toContain("Lesson list is a database.");
    expect(notes.split("\n")).toHaveLength(new Set(plan.nodes.filter((n) => n.service).map((n) => n.service)).size);
  });

  it("never describes a mission's missing part", async () => {
    const { conceptNotes } = await import("./cloudCoach");
    const m = MISSIONS.find((x) => x.id === "audio-library")!;
    const { half } = holeOut(m.plan, m.holes);
    expect(conceptNotes(half)).not.toMatch(/content network|copies near visitors/i);
  });
});

describe("askCoach grounding", () => {
  it("grounds on the same facts the model sees, including the general ideas, and asks with the plain question", async () => {
    const { conceptNotes } = await import("./cloudCoach");
    const plan = MISSIONS.find((m) => m.id === "audio-library")!.plan;
    converse.mockResolvedValue(reply({ answer: "The shelf keeps the recorded lessons as files." }));
    const r = await askCoach({ graph: plan, question: "Why is the shelf in my plan?", history: [], deadline: deadline() });
    expect(r.outcome).toBe("answered");
    const opts = guardOut.mock.calls[0]![2] as { groundingSource: string; query: string };
    expect(opts.groundingSource).toContain(conceptNotes(plan));
    expect(opts.query).toContain("Recorded lessons is S3");
    const req = (converse.mock.calls[0]![0] as { build: (m: string) => { messages: { content: { text: string }[] }[]; system: { text: string }[] } }).build("m");
    expect(req.messages[0]!.content[0]!.text).toContain(conceptNotes(plan));
    expect(req.system[0]!.text).toContain("Stay close to the wording of the facts.");
  });

  it("with no hint level, checks and says the answer without its closing question", async () => {
    converse.mockResolvedValue(reply({ answer: "The shelf holds your files. Without it, files could be lost. What file do you want to store first?" }));
    const r = await askCoach({ graph: mission.plan, question: "Why is the shelf here?", history: [], deadline: deadline() });
    expect(guardOut.mock.calls[0]![0]).toBe("The shelf holds your files. Without it, files could be lost.");
    expect(r).toMatchObject({ outcome: "answered", answer: "The shelf holds your files. Without it, files could be lost." });
  });

  it("with a hint level, keeps the closing question the ladder asks for", async () => {
    const { half } = holeOut(mission.plan, mission.holes);
    converse.mockResolvedValue(reply({ answer: "Students far away wait a long time. What could keep copies closer?" }));
    const r = await askCoach({ graph: half, question: "What is missing?", history: [], missionId: mission.id, rung: 1, deadline: deadline() });
    expect(guardOut.mock.calls[0]![0]).toBe("Students far away wait a long time. What could keep copies closer?");
    expect(r.answer).toBe("Students far away wait a long time. What could keep copies closer?");
  });
});

describe("dropClosingQuestion", () => {
  it("drops trailing questions but never the whole answer", async () => {
    const { dropClosingQuestion } = await import("./cloudCoach");
    expect(dropClosingQuestion("It keeps files. Why? Want more?")).toBe("It keeps files.");
    expect(dropClosingQuestion("Is it the cache?")).toBe("Is it the cache?");
    expect(dropClosingQuestion("Is it fast? Yes, it is fast.")).toBe("Is it fast? Yes, it is fast.");
  });
});

describe("absentPart", () => {
  it("names a kind of part the plan does not have, but never the mission's hidden one", async () => {
    const { absentPart } = await import("./cloudCoach");
    const library = MISSIONS.find((m) => m.id === "audio-library")!;
    expect(absentPart("What does the queue do?", library.plan)).toContain("no queue");
    expect(absentPart("What does SQS do here?", library.plan)).toContain("no queue");
    expect(absentPart("Why keep files in storage?", library.plan)).toBeNull();
    const half = holeOut(library.plan, [...library.holes]).half;
    expect(absentPart("What does the content network do?", half, library.holes)).toBeNull();
  });

  it("is said when an answer about a missing part is refused", async () => {
    converse.mockResolvedValue(reply({ answer: "The queue holds jobs." }));
    guardOut.mockResolvedValue({ intervened: true, blocked: true, text: "", reasons: ["grounding"] });
    const library = MISSIONS.find((m) => m.id === "audio-library")!;
    const r = await askCoach({ graph: library.plan, question: "What does the queue do?", history: [], deadline: deadline() });
    expect(r.outcome).toBe("not_grounded");
    expect(r.answer).toContain("Your plan has no queue yet");
  });
});

describe("askCoach with a hint level", () => {
  it("says the mission's hint when the answer is not grounded", async () => {
    converse.mockResolvedValue(reply({ answer: "Something." }));
    guardOut.mockResolvedValue({ intervened: true, blocked: true, text: "", reasons: ["grounding"] });
    const r = await askCoach({ graph: mission.plan, question: "What is missing?", history: [], missionId: mission.id, rung: 2, deadline: deadline() });
    expect(r).toMatchObject({ outcome: "not_grounded", answer: mission.hints[1] });
  });
});

describe("askCoach for a fast listener", () => {
  type Req = { system: { text: string }[]; toolConfig: { tools: { toolSpec: { inputSchema: { json: { properties: Record<string, unknown>; required: string[] } } } }[] } };
  const request = () => (converse.mock.calls[0]![0] as { build: (m: string) => Req }).build("m");

  it("asks for a core, checks it with the answer in one call and clips it to six words", async () => {
    converse.mockResolvedValue(reply({ core: "The shelf keeps your files safe and sound forever", answer: "The shelf holds your files. Without it, files could be lost." }));
    const r = await askCoach({ graph: mission.plan, question: "Why is the shelf here?", history: [], brief: true, deadline: deadline() });
    expect(r).toMatchObject({ outcome: "answered", core: "The shelf keeps your files safe", answer: "The shelf holds your files. Without it, files could be lost." });
    expect(guardOut).toHaveBeenCalledTimes(1);
    expect(guardOut.mock.calls[0]![0]).toBe("The shelf keeps your files safe\nThe shelf holds your files. Without it, files could be lost.");
    const req = request();
    expect(req.system[0]!.text).toContain("at most six words");
    expect(req.toolConfig.tools[0]!.toolSpec.inputSchema.json.required).toEqual(["core", "answer"]);
  });

  it("withholds a core that gives the hidden part away below hint level 3", async () => {
    const { half, removed } = holeOut(mission.plan, mission.holes);
    const name = removed[0]!.service!;
    converse.mockResolvedValue(reply({ core: `Add ${name}`, answer: "Students far away wait a long time. What could help?" }));
    const r = await askCoach({ graph: half, question: "What is missing?", history: [], missionId: mission.id, rung: 1, brief: true, deadline: deadline() });
    expect(r).toMatchObject({ outcome: "withheld", answer: mission.hints[0] });
    expect(r.core).toBeUndefined();
  });

  it("has no core on a fallback", async () => {
    converse.mockResolvedValue(reply({ core: "Made up", answer: "Made up." }));
    guardOut.mockResolvedValue({ intervened: true, blocked: true, text: "", reasons: ["grounding"] });
    const r = await askCoach({ graph: mission.plan, question: "Why?", history: [], brief: true, deadline: deadline() });
    expect(r.outcome).toBe("not_grounded");
    expect(r.core).toBeUndefined();
  });

  it("asks for no core and returns none when brief is off", async () => {
    converse.mockResolvedValue(reply({ core: "Ignored core", answer: "The kitchen does the work." }));
    const r = await askCoach({ graph: mission.plan, question: "What does this part do?", history: [], deadline: deadline() });
    expect(r.core).toBeUndefined();
    expect(guardOut.mock.calls[0]![0]).toBe("The kitchen does the work.");
    const req = request();
    expect(req.toolConfig.tools[0]!.toolSpec.inputSchema.json.properties).not.toHaveProperty("core");
    expect(req.system[0]!.text).not.toContain("at most six words");
  });
});

describe("clipCore", () => {
  it("keeps at most six words and ignores what is not text", async () => {
    const { clipCore } = await import("./cloudCoach");
    expect(clipCore("  one two   three four five six seven ")).toBe("one two three four five six");
    expect(clipCore(42)).toBe("");
  });
});

describe("askCoach when only the relevance check refuses", () => {
  const library = () => MISSIONS.find((m) => m.id === "audio-library")!.plan;
  const relevance = { intervened: true, blocked: true, text: "", reasons: ["grounding:RELEVANCE:BLOCKED"], grounding: 0.93, relevance: 0.36 };
  type Opts = { step: string; attempt: number; promptVersion: string; build: (m: string) => { system: { text: string }[]; inferenceConfig: { maxTokens: number } } };
  const opts = (i: number) => converse.mock.calls[i]![0] as Opts;

  it("asks once more with the exact question first, then checks again", async () => {
    converse.mockResolvedValueOnce(reply({ answer: "It is a shelf." })).mockResolvedValueOnce(reply({ answer: "The lesson list keeps the names of the lessons." }));
    guardOut.mockResolvedValueOnce(relevance);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const r = await askCoach({ graph: library(), question: "Why is the lesson list here?", history: [], deadline: deadline() });
    expect(r).toMatchObject({ outcome: "answered", answer: "The lesson list keeps the names of the lessons.", costMicros: 80 });
    expect(converse).toHaveBeenCalledTimes(2);
    expect(guardOut).toHaveBeenCalledTimes(2);
    expect(opts(1)).toMatchObject({ step: "coach_ask_retry", attempt: 2 });
    expect(opts(1).promptVersion).toContain("coach_ask_retry@");
    expect(opts(1).build("m").system[0]!.text).toContain("exact question in your first sentence");
    expect(opts(1).build("m").inferenceConfig.maxTokens).toBe(600);
    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("coach_ask_retry"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("lesson list");
    log.mockRestore();
  });

  it("keeps the core on the new try for a fast listener", async () => {
    converse.mockResolvedValueOnce(reply({ core: "A shelf", answer: "It is a shelf." })).mockResolvedValueOnce(reply({ core: "It keeps lesson names", answer: "The lesson list keeps the names of the lessons." }));
    guardOut.mockResolvedValueOnce(relevance);
    vi.spyOn(console, "log").mockImplementationOnce(() => {});
    const r = await askCoach({ graph: library(), question: "Why is the lesson list here?", history: [], brief: true, deadline: deadline() });
    expect(r).toMatchObject({ outcome: "answered", core: "It keeps lesson names", answer: "The lesson list keeps the names of the lessons." });
    expect(opts(1).promptVersion).toMatch(/coach_ask@.*coach_brief@.*coach_ask_retry@/);
  });

  it("tries at most once", async () => {
    converse.mockResolvedValue(reply({ answer: "It is a shelf." }));
    guardOut.mockResolvedValue(relevance);
    vi.spyOn(console, "log").mockImplementationOnce(() => {});
    const r = await askCoach({ graph: library(), question: "Why is the lesson list here?", history: [], deadline: deadline() });
    expect(r.outcome).toBe("not_grounded");
    expect(converse).toHaveBeenCalledTimes(2);
    expect(guardOut).toHaveBeenCalledTimes(2);
  });

  it("never tries again for a grounding refusal", async () => {
    converse.mockResolvedValue(reply({ answer: "Made up." }));
    guardOut.mockResolvedValue({ ...relevance, reasons: ["grounding:GROUNDING:BLOCKED", "grounding:RELEVANCE:BLOCKED"] });
    const r = await askCoach({ graph: library(), question: "Why is the lesson list here?", history: [], deadline: deadline() });
    expect(r.outcome).toBe("not_grounded");
    expect(converse).toHaveBeenCalledTimes(1);
  });

  it("never tries again for a content refusal", async () => {
    converse.mockResolvedValue(reply({ answer: "Something." }));
    guardOut.mockResolvedValue({ ...relevance, reasons: ["content:VIOLENCE:BLOCKED", "grounding:RELEVANCE:BLOCKED"] });
    await askCoach({ graph: library(), question: "Why is the lesson list here?", history: [], deadline: deadline() });
    expect(converse).toHaveBeenCalledTimes(1);
  });

  it("never tries again when no model and check fit before the deadline", async () => {
    converse.mockResolvedValue(reply({ answer: "It is a shelf." }));
    guardOut.mockResolvedValue(relevance);
    const r = await askCoach({ graph: library(), question: "Why is the lesson list here?", history: [], deadline: Date.now() + 5_000 });
    expect(r.outcome).toBe("not_grounded");
    expect(converse).toHaveBeenCalledTimes(1);
  });
});

describe("prompt versions and the model catalog", () => {
  it("every coach call logs its prompt version", async () => {
    converse.mockResolvedValue(reply({ answer: "The kitchen does the work." }));
    await askCoach({ graph: mission.plan, question: "What does this part do?", history: [], deadline: deadline() });
    expect((converse.mock.calls[0]![0] as { promptVersion: string }).promptVersion).toBe("coach_ask@2027-01-01+coach_shared@2027-01-01");
  });

  it("each prompt has a unique version id and every coach model has a known price", async () => {
    const prompts = await import("./prompts");
    const list = Object.values(prompts).filter((p): p is { id: string; version: string; text: string } => typeof p === "object" && p !== null && "version" in p);
    expect(list.length).toBeGreaterThanOrEqual(8);
    for (const p of list) expect(p.version).toMatch(new RegExp(`^${p.id}@[0-9]{4}-[0-9]{2}-[0-9]{2}$`));
    expect(new Set(list.map((p) => p.version)).size).toBe(list.length);
    const { COACH_MODELS, coachChain } = await import("./models");
    const { costMicros } = await import("../aws");
    vi.stubEnv("UNSEEN_MODEL_COACH", undefined);
    vi.stubEnv("UNSEEN_MODEL_TUTOR", undefined);
    expect(coachChain()).toEqual(COACH_MODELS.map((m) => m.id));
    vi.unstubAllEnvs();
    for (const m of COACH_MODELS) {
      expect(m.id).toContain(m.priceKey);
      // An unknown model is priced at 15 USD per million input tokens; a listed one never is.
      expect(costMicros(m.id, 1_000_000, 0)).toBeLessThan(15_000_000);
    }
  });
});
