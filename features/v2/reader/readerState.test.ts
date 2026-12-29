import { describe, expect, it } from "vitest";
import { UNCLEAR_NOTE, speakStream } from "@/core/v2/reader";
import { initialReader, readerReducer, type ReaderAction, type ReaderState } from "./readerState";
import { sampleStream } from "./sample";

const run = (actions: ReaderAction[], from: ReaderState = initialReader) => actions.reduce(readerReducer, from);
const heard = (s: ReaderState): ReaderState => readerReducer(s, { type: "heard", seq: s.speech!.seq });

describe("reader state", () => {
  const stream = sampleStream();
  const lines = speakStream(stream).lines;

  it("opens a stream ready to read and reads the first sentence on Space", () => {
    const ready = run([{ type: "load", stream }]);
    expect(ready.mode).toBe("ready");
    expect(ready.speech?.text).toMatch(/Press Space to read/);
    const reading = readerReducer(ready, { type: "toggle" });
    expect(reading.mode).toBe("reading");
    expect(reading.speech?.text).toBe(lines[0]!.text);
  });

  it("goes on by itself only when the current words were heard", () => {
    const reading = run([{ type: "load", stream }, { type: "toggle" }]);
    expect(readerReducer(reading, { type: "heard", seq: reading.speech!.seq - 1 })).toBe(reading);
    expect(heard(reading).speech?.text).toBe(lines[1]!.text);
  });

  it("pauses and resumes at the same sentence", () => {
    const second = heard(run([{ type: "load", stream }, { type: "toggle" }]));
    const paused = readerReducer(second, { type: "toggle" });
    expect(paused.mode).toBe("paused");
    expect(paused.saved?.sentenceText).toBe(lines[1]!.text);
    expect(paused.status).toBe(`Paused at: ${lines[1]!.text}`);
    // A late "heard" from the cut off sentence changes nothing.
    expect(readerReducer(paused, { type: "heard", seq: second.speech!.seq })).toBe(paused);
    const again = readerReducer(paused, { type: "toggle" });
    expect(again.speech?.text).toBe(lines[1]!.text);
  });

  it("moves on after a pause that came once most of the sentence was heard", () => {
    const second = heard(run([{ type: "load", stream }, { type: "toggle" }]));
    const early = readerReducer(second, { type: "toggle", heardMs: 100 });
    expect(early.saved?.sentenceText).toBe(lines[1]!.text);
    const late = readerReducer(second, { type: "toggle", heardMs: 60_000 });
    expect(late.saved?.sentenceText).toBe(lines[2]!.text);
    expect(readerReducer(late, { type: "toggle" }).speech?.text).toBe(lines[2]!.text);
    expect(readerReducer(readerReducer(late, { type: "toggle" }), { type: "repeat" }).speech?.text).toBe(lines[2]!.text);
  });

  it("restores a saved place on load and says where", () => {
    const paused = readerReducer(heard(run([{ type: "load", stream }, { type: "toggle" }])), { type: "pause" });
    const reopened = run([{ type: "load", stream: sampleStream(), saved: paused.saved }]);
    expect(reopened.mode).toBe("paused");
    expect(reopened.status).toBe(`Resuming at: ${lines[1]!.text}`);
    expect(readerReducer(reopened, { type: "toggle" }).speech?.text).toBe(lines[1]!.text);
  });

  it("ignores a saved place from another stream", () => {
    const other = { ...run([{ type: "load", stream }, { type: "toggle" }, { type: "pause" }]).saved!, streamId: "other" };
    expect(run([{ type: "load", stream, saved: other }]).mode).toBe("ready");
  });

  it("moves by block and repeats the sentence", () => {
    const next = run([{ type: "load", stream }, { type: "toggle" }, { type: "nextBlock" }]);
    expect(next.cursor.blockIndex).toBe(1);
    const repeated = readerReducer(next, { type: "repeat" });
    expect(repeated.speech?.text).toBe(next.speech?.text);
    expect(repeated.speech?.seq).toBe(next.speech!.seq + 1);
    expect(readerReducer(next, { type: "previousBlock" }).cursor.blockIndex).toBe(0);
  });

  it("hands an exact diagram to the Conductor and comes back to the next block", () => {
    const at = run([{ type: "load", stream }, { type: "toggle" }, { type: "nextDiagram" }]);
    expect(at.mode).toBe("diagram");
    expect(at.handoff?.diagramId).toBe("sample-parabola");
    // Reading keys wait while the Conductor has the diagram.
    expect(readerReducer(at, { type: "nextBlock" })).toBe(at);
    const back = readerReducer(at, { type: "backToReading", state: at.handoff!.resumeState });
    expect(back.mode).toBe("reading");
    expect(back.speech?.text).toMatch(/^Back to reading\. Handwritten note/);
    expect(stream.blocks[back.cursor.blockIndex]?.kind).toBe("handwritten_note");
    // A note part that needs a teacher's check is never guessed.
    expect(heard(back).speech?.text).toBe(UNCLEAR_NOTE);
  });

  it("only describes a diagram with no exact version, then reads on", () => {
    const first = run([{ type: "load", stream }, { type: "toggle" }, { type: "nextDiagram" }]);
    const back = readerReducer(first, { type: "backToReading", state: first.handoff!.resumeState });
    const sketch = readerReducer(back, { type: "nextDiagram" });
    expect(sketch.describe?.diagramId).toBe("sample-sketch");
    expect(sketch.speech?.text).toMatch(/I can only describe this diagram/);
    expect(heard(sketch).speech?.text).toBe("That is the end of the sample.");
  });

  it("says calmly when there is no further diagram, and at the end", () => {
    const end = run([{ type: "load", stream }, { type: "toggle" }, { type: "nextDiagram" }]);
    const last = readerReducer(readerReducer(end, { type: "backToReading", state: end.handoff!.resumeState }), { type: "nextDiagram" });
    const none = readerReducer(last, { type: "nextDiagram" });
    expect(none.mode).toBe("paused");
    expect(none.speech?.text).toMatch(/no more diagrams/);
    const finished = heard(heard(last));
    expect(finished.mode).toBe("ended");
    expect(readerReducer(finished, { type: "toggle" }).speech?.text).toBe(lines[0]!.text);
  });

  it("stops with Escape and keeps the place", () => {
    const stopped = run([{ type: "load", stream }, { type: "toggle" }, { type: "stop" }]);
    expect(stopped.mode).toBe("paused");
    expect(stopped.saved?.sentenceText).toBe(lines[0]!.text);
  });

  it("asks for a document before any reading key", () => {
    expect(run([{ type: "toggle" }]).speech?.text).toMatch(/Choose a document/);
  });
});
