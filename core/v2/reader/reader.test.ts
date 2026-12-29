import { TACTILE_SCHEMA_ID, type TactileDocInput } from "@unseen/tactile-schema";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_BREATH } from "../neuro/chunker";
import { DisclosureGate } from "../neuro/disclosure";
import {
  ConductorError,
  UNCLEAR_NOTE,
  assertDocumentStream,
  blockSentences,
  createConductor,
  currentSentence,
  detectMcq,
  fromPageReading,
  interceptAt,
  nextBlock,
  nextSentence,
  parseDocumentStream,
  pause,
  previousBlock,
  previousSentence,
  resume,
  seek,
  speakStream,
  splitSentences,
  splitWords,
  startCursor,
  useSegmenterFallback,
  type ConductorOutput,
  type DocumentStream,
  type ReadingCursor,
} from "./index";

const parabola = (extra: Partial<TactileDocInput["meta"]> = {}): TactileDocInput => ({
  schema: TACTILE_SCHEMA_ID,
  id: "parabola",
  meta: { title: "A parabola", subject: "math.functions", ...extra },
  space: { dimensions: 2, x: { min: -5, max: 5 }, y: { min: -5, max: 5 }, grid: { major: 1 } },
  elements: [{ id: "f", type: "function", expr: "x^2 - 4" }],
});

const mixed = (...args: [doc?: unknown]): DocumentStream => {
  const doc = args.length ? args[0] : parabola();
  return assertDocumentStream({
    id: "lesson",
    title: "Quadratics",
    blocks: [
      { kind: "heading", id: "h", text: "Quadratic graphs", level: 1 },
      { kind: "prose", id: "p1", text: "A parabola is a U shaped curve, e.g. the graph of y = x^2. Its lowest point is 3.5 cm below Fig. 2 in the book. Read on." },
      { kind: "mcq", id: "q", stem: "Which value is a root?", options: [{ key: "a", text: "2" }, { key: "b", text: "5" }], answerKey: "a" },
      { kind: "math_equation", id: "m", source: "y = x^2 - 4" },
      { kind: "table", id: "t", caption: "Values", header: ["x", "y"], rows: [["0", "-4"], ["2", "0"]] },
      { kind: "diagram_ref", id: "d", diagramId: "fig-1", description: "The graph of y = x^2 - 4.", where: "below the table", doc },
      { kind: "prose", id: "p2", text: "After the diagram we go on. This is the last part." },
    ],
  });
};

afterEach(() => useSegmenterFallback(false));

describe("segmentation", () => {
  for (const fallback of [false, true]) {
    it(`keeps abbreviations, decimals and figure numbers inside a sentence (${fallback ? "regex" : "Intl.Segmenter"})`, () => {
      useSegmenterFallback(fallback);
      expect(splitSentences("A parabola is a U shaped curve, e.g. the graph of y = x^2. Its lowest point is 3.5 cm below Fig. 2 in the book. Read on.")).toEqual([
        "A parabola is a U shaped curve, e.g. the graph of y = x^2.",
        "Its lowest point is 3.5 cm below Fig. 2 in the book.",
        "Read on.",
      ]);
      expect(splitSentences("Is it true? Yes! See i.e. the proof.")).toEqual(["Is it true?", "Yes!", "See i.e. the proof."]);
      expect(splitSentences("No. 5 is next. No. That is wrong.")).toEqual(["No. 5 is next.", "No.", "That is wrong."]);
      const words = splitWords("It is 3.5 cm, don't stop");
      expect(words.map((w) => w.text)).toEqual(["It", "is", "3.5", "cm", "don't", "stop"]);
      expect(words[2]!.start).toBe(6);
    });
  }
});

describe("document stream", () => {
  it("validates input and gives every block an id", () => {
    const r = parseDocumentStream({ id: "s", title: "T", blocks: [{ kind: "prose", text: "One." }, { kind: "heading", text: "Two" }] });
    expect(r.ok && r.stream.blocks.map((b) => b.id)).toEqual(["b1", "b2"]);
    expect(parseDocumentStream({ id: "s", title: "T", blocks: [] }).ok).toBe(false);
    expect(parseDocumentStream({ id: "s", title: "T", blocks: [{ kind: "prose", id: "x", text: "a" }, { kind: "prose", id: "x", text: "b" }] }).ok).toBe(false);
    expect(parseDocumentStream({ id: "s", title: "T", blocks: [{ kind: "mcq", stem: "Q", options: [{ key: "A", text: "only one" }] }] }).ok).toBe(false);
  });

  it("speaks a mixed sequence: tables by row with header names, options by letter, math through the prosody compiler", () => {
    const s = mixed();
    const lines = speakStream(s).lines.map((l) => l.text);
    expect(lines).toEqual([
      "Quadratic graphs",
      "A parabola is a U shaped curve, e.g. the graph of y = x^2.",
      "Its lowest point is 3.5 cm below Fig. 2 in the book.",
      "Read on.",
      "Which value is a root?",
      "Option A: 2.",
      "Option B: 5.",
      "Equation: y, equals x squared, minus 4",
      "Table: Values, with 2 columns and 2 rows.",
      "Row 1: x 0, y -4.",
      "Row 2: x 2, y 0.",
      "Diagram: The graph of y = x^2 - 4.",
      "It is below the table.",
      "After the diagram we go on.",
      "This is the last part.",
    ]);
    // The answer key is never read aloud, and the equation keeps its prosody parts.
    expect(lines.join(" ")).not.toMatch(/answer/i);
    expect(speakStream(s).lines[7]!.parts?.some((p) => p.text === "equals")).toBe(true);
  });

  it("reads an unclear handwritten note honestly, never guessing", () => {
    const [note] = assertDocumentStream({
      id: "n",
      title: "Note",
      blocks: [{ kind: "handwritten_note", text: "x = 4 then ?#", confidence: 0.4, segments: [{ text: "x = 4", confidence: 0.9 }, { text: "?#", confidence: 0.2 }] }],
    }).blocks;
    expect(blockSentences(note!).map((s) => s.text)).toEqual(["Handwritten note.", "x = 4", UNCLEAR_NOTE]);
  });
});

describe("reading cursor", () => {
  it("moves by sentence and by block, and seeks by offset", () => {
    const s = mixed();
    let c = startCursor(s);
    expect(currentSentence(s, c)?.text).toBe("Quadratic graphs");
    c = nextSentence(s, c);
    expect(c).toMatchObject({ blockIndex: 1, sentenceIndex: 0 });
    c = nextBlock(s, c);
    expect(currentSentence(s, c)?.text).toBe("Which value is a root?");
    c = previousSentence(s, c);
    expect(currentSentence(s, c)?.text).toBe("Read on.");
    c = previousBlock(s, c);
    expect(c).toMatchObject({ blockIndex: 0, sentenceIndex: 0 });
    const line = speakStream(s).lines[5]!;
    expect(seek(s, line.start + 3)).toEqual({ blockIndex: 2, sentenceIndex: 1, charOffset: line.start + 3 });
    // The space between two sentences belongs to the next one.
    expect(seek(s, line.end)).toMatchObject({ blockIndex: 2, sentenceIndex: 2 });
    expect(seek(s, 1e9).blockIndex).toBe(s.blocks.length);
    let end: ReadingCursor = startCursor(s);
    for (let i = 0; i < 40; i++) end = nextSentence(s, end);
    expect(end.blockIndex).toBe(s.blocks.length);
  });

  it("pauses mid sentence and resumes at the start of that exact sentence", () => {
    const s = mixed();
    const line = speakStream(s).lines[2]!;
    const mid: ReadingCursor = { blockIndex: 1, sentenceIndex: 1, charOffset: line.start + 20 };
    const state = pause(s, mid);
    expect(state).toMatchObject({ blockId: "p1", sentenceText: line.text, offsetInSentence: 0 });
    expect(state.cursor.charOffset).toBe(line.start);
    const back = resume(s, JSON.parse(JSON.stringify(state)));
    expect(back.match).toBe("exact");
    expect(back.cursor).toEqual({ blockIndex: 1, sentenceIndex: 1, charOffset: line.start });
  });

  it("resumes by word at the start of the word being said", () => {
    const s = mixed();
    const line = speakStream(s).lines[2]!;
    const inWord = line.text.indexOf("3.5") + 1;
    const state = pause(s, { blockIndex: 1, sentenceIndex: 1, charOffset: line.start + inWord }, { byWord: true });
    expect(state.word).toBe("3.5");
    expect(state.offsetInSentence).toBe(line.text.indexOf("3.5"));
    expect(resume(s, state).cursor.charOffset).toBe(line.start + line.text.indexOf("3.5"));
  });

  it("finds the same sentence after the stream was edited", () => {
    const s = mixed();
    const line = speakStream(s).lines[2]!;
    const state = pause(s, { blockIndex: 1, sentenceIndex: 1, charOffset: line.start + 5 });

    // A block added above: the same sentence, moved.
    const added = assertDocumentStream({ ...s, blocks: [{ kind: "prose", id: "new", text: "A new opening line." }, ...s.blocks] });
    const moved = resume(added, state);
    expect(moved.match).toBe("moved");
    expect(currentSentence(added, moved.cursor)?.text).toBe(line.text);

    // The sentence was edited: the closest sentence by its words.
    const edited = assertDocumentStream({ ...s, blocks: s.blocks.map((b) => (b.id === "p1" ? { ...b, text: "A parabola is a U shaped curve. Its lowest point is 3.5 cm below Fig. 3 in the book. Read on." } : b)) });
    const similar = resume(edited, state);
    expect(similar.match).toBe("similar");
    expect(similar.sentence).toBe("Its lowest point is 3.5 cm below Fig. 3 in the book.");

    // The sentence is gone, the block stays: its start.
    const rewritten = assertDocumentStream({ ...s, blocks: s.blocks.map((b) => (b.id === "p1" ? { ...b, text: "Completely different words here." } : b)) });
    expect(resume(rewritten, state)).toMatchObject({ match: "block", cursor: { blockIndex: 1, sentenceIndex: 0 } });

    // The block is gone too: the nearest block.
    const removed = assertDocumentStream({ ...s, blocks: s.blocks.filter((b) => b.id !== "p1") });
    expect(resume(removed, state)).toMatchObject({ match: "nearest", cursor: { blockIndex: 1, sentenceIndex: 0 } });

    expect(() => resume(s, { ...state, cursor: { blockIndex: -1, sentenceIndex: 0, charOffset: 0 } })).toThrow();
  });
});

describe("diagram interceptor", () => {
  const diagramCursor = (s: DocumentStream) => {
    const line = speakStream(s).lines.find((l) => l.blockId === "d")!;
    return { blockIndex: line.blockIndex, sentenceIndex: line.sentenceIndex, charOffset: line.start };
  };

  it("hands a checked diagram to the explorer with the place to resume after it", () => {
    const s = mixed();
    expect(interceptAt(s, startCursor(s))).toBeNull();
    const event = interceptAt(s, diagramCursor(s));
    expect(event?.kind).toBe("handoff");
    if (event?.kind !== "handoff") return;
    expect(event.diagramId).toBe("fig-1");
    expect(event.doc.id).toBe("parabola");
    expect(event.resumeState).toMatchObject({ blockId: "p2", sentenceText: "After the diagram we go on." });
    expect(resume(s, event.resumeState).match).toBe("exact");
  });

  it("only describes a missing, invalid or low confidence diagram, and says so", () => {
    for (const doc of [undefined, { schema: "nope" }, parabola({ confidence: "low" })]) {
      const s = mixed(doc);
      const event = interceptAt(s, diagramCursor(s));
      expect(event?.kind).toBe("describe");
      if (event?.kind !== "describe") continue;
      expect(event.spoken.startsWith("The graph of y = x^2 - 4.")).toBe(true);
      expect(event.spoken).toMatch(/only describe/);
      expect(event.suggest).toBe("exact_input");
      expect(event.reasons.length).toBeGreaterThan(0);
    }
  });

  it("falls back on a low geometry category confidence, but not on another category by default", () => {
    const geometry = mixed(parabola({ categoryConfidence: [{ category: "geometry", level: "low", reason: "Angles were hard to read.", suggest: "verify_by_teacher" }] }));
    const event = interceptAt(geometry, diagramCursor(geometry));
    expect(event).toMatchObject({ kind: "describe", suggest: "verify_by_teacher" });
    if (event?.kind === "describe") expect(event.reasons[0]).toMatch(/geometry.*low confidence: Angles were hard to read\./);
    const chart = mixed(parabola({ categoryConfidence: [{ category: "chart", level: "low", reason: "Bars were faint." }] }));
    expect(interceptAt(chart, diagramCursor(chart))?.kind).toBe("handoff");
    expect(interceptAt(chart, diagramCursor(chart), { strictCategories: ["chart"] })?.kind).toBe("describe");
  });
});

describe("AI Conductor", () => {
  const state = () => pause(mixed(), { blockIndex: 6, sentenceIndex: 0, charOffset: speakStream(mixed()).lines[13]!.start });
  const breathsOk = (o: ConductorOutput) => o.breaths.every((b) => b.length >= 1 && b.length <= MAX_BREATH);

  it("runs overview, layers 1 to 3, predict, reveal and resume in order", () => {
    const resumeState = state();
    const c = createConductor(parabola(), resumeState);
    const outputs: ConductorOutput[] = [];
    outputs.push(c.next());
    expect(outputs[0]!.cues).toEqual([{ sound: "shape-sweep", durationMs: 2000 }]);
    expect(outputs[0]!.breaths).toHaveLength(1);
    expect(outputs[0]!.breaths[0]).toHaveLength(1);
    expect(splitSentences(outputs[0]!.breaths[0]![0]!)).toHaveLength(1);
    outputs.push(c.next(), c.next(), c.next());
    expect(outputs.map((o) => o.step)).toEqual(["overview", "layer-1", "layer-2", "layer-3"]);
    expect(outputs[2]!.breaths.flat().join(" ")).toMatch(/key point/);
    const ask = c.next();
    expect(ask).toMatchObject({ step: "predict", awaiting: "prediction" });
    expect(ask.breaths.flat().join(" ")).toMatch(/where do you think the vertex is/);
    // Nothing about the place was said before the guess.
    expect([...outputs, ask].flatMap((o) => o.breaths.flat()).join(" ")).not.toMatch(/minus 4/);
    const reveal = c.next("x = 1");
    expect(reveal.step).toBe("reveal");
    expect(reveal.breaths.flat().join(" ")).toMatch(/vertex is at x 0, y minus 4/);
    const end = c.next();
    expect(end).toMatchObject({ step: "resume", done: true, resume: { kind: "resume", reason: "finished", resumeState } });
    expect(c.next()).toBe(end);
    for (const o of [...outputs, ask, reveal, end]) {
      expect(breathsOk(o)).toBe(true);
      expect(o.speak).toHaveLength(o.breaths.length);
    }
    expect(c.disclosureState().heard.parabola).toEqual([1, 2, 3]);
  });

  it("never reveals before a guess or an allowed skip", () => {
    const c = createConductor(parabola(), state(), { skipAfterHints: 1 });
    for (let i = 0; i < 4; i++) c.next();
    expect(c.next().step).toBe("predict");
    const nudge = c.next();
    expect(nudge.step).toBe("predict");
    expect(nudge.breaths.flat().join(" ")).toMatch(/Have a guess first/);
    const hint = c.next("skip");
    expect(hint.step).toBe("predict");
    expect(hint.breaths.flat().join(" ")).toMatch(/near the middle/);
    const reveal = c.next("skip");
    expect(reveal.step).toBe("reveal");
    expect(reveal.breaths.flat().join(" ")).toMatch(/skipped the guess/);
  });

  it("handles repeat, back to reading and skip at any time", () => {
    const resumeState = state();
    const a = createConductor(parabola(), resumeState);
    const first = a.next();
    expect(a.next("repeat")).toEqual(first);
    expect(a.next("back to reading")).toMatchObject({ done: true, resume: { reason: "back", resumeState } });
    const b = createConductor(parabola(), resumeState);
    b.next();
    expect(b.next("skip")).toMatchObject({ done: true, resume: { reason: "skip" } });
  });

  it("respects a shared disclosure gate and refuses a diagram that fails the gate", () => {
    const gate = new DisclosureGate();
    const c = createConductor(parabola(), state(), { disclosure: gate });
    c.next();
    c.next();
    expect(gate.hasHeard("parabola", 1)).toBe(true);
    expect(gate.hasHeard("parabola", 2)).toBe(false);
    expect(() => createConductor({ schema: "nope" }, state())).toThrow(ConductorError);
  });

  it("takes a spoken guess such as 'x equals minus 2' and finishes in a bounded number of steps", () => {
    const c = createConductor({ ...parabola(), id: "shifted", elements: [{ id: "f", type: "function", expr: "(x + 2)^2 + 1" }] }, state());
    const steps: string[] = [];
    for (let i = 0; i < 12 && !c.done; i++) {
      const o = c.next(c.step === "predict" && steps.includes("predict") ? "x equals minus 2" : undefined);
      steps.push(o.step);
      if (o.step === "reveal") expect(o.breaths.flat().join(" ")).toMatch(/Your guess, minus 2, was close/);
    }
    expect(steps).toEqual(["overview", "layer-1", "layer-2", "layer-3", "predict", "reveal", "resume"]);
  });
});

describe("page reading to stream", () => {
  it("maps headings, text, equations and diagrams and finds simple multiple choice questions", () => {
    const s = fromPageReading(
      {
        title: "Roots",
        subject: "math",
        blocks: [
          { kind: "heading", text: "Roots of a quadratic" },
          { kind: "text", text: "A root is where the curve meets the x axis." },
          { kind: "equation", text: "y = x^2 - 4" },
          { kind: "diagram", text: "The parabola y = x^2 - 4 crossing the x axis twice.", where: "top right" },
          { kind: "text", text: "Which is a root of y = x^2 - 4? A) 2 B) 4 C) 0" },
          { kind: "heading", text: "Practice" },
        ],
      },
      "page-1",
    );
    expect(s.blocks.map((b) => b.kind)).toEqual(["heading", "prose", "math_equation", "diagram_ref", "mcq", "heading"]);
    expect(s.blocks[0]).toMatchObject({ level: 1 });
    expect(s.blocks[5]).toMatchObject({ level: 2 });
    expect(s.blocks[3]).toMatchObject({ diagramId: "page-1-diagram-1", where: "top right" });
    expect(s.blocks[4]).toMatchObject({ stem: "Which is a root of y = x^2 - 4?", options: [{ key: "A", text: "2" }, { key: "B", text: "4" }, { key: "C", text: "0" }] });
    expect(detectMcq("Plan A) is good.")).toBeNull();
    expect(detectMcq("Pick one: (a) red (b) blue")).toEqual({ stem: "Pick one:", options: [{ key: "A", text: "red" }, { key: "B", text: "blue" }] });
  });
});
