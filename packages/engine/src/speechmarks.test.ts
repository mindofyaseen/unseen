import { describe, expect, it } from "vitest";
import { estimateWordMarks, parsePollyMarks, wordAt } from "./speechmarks";

describe("speech marks", () => {
  it("maps Polly marks onto the plain text, not the SSML", () => {
    const text = "The top is at x equals 2. Then it falls.";
    const nd = [
      `{"time":0,"type":"sentence","start":60,"end":85,"value":"The top is at x equals 2."}`,
      `{"time":6,"type":"word","start":60,"end":63,"value":"The"}`,
      `{"time":180,"type":"word","start":64,"end":67,"value":"top"}`,
      `{"time":900,"type":"word","start":82,"end":83,"value":"2"}`,
      `{"time":1500,"type":"sentence","start":100,"end":115,"value":"Then it falls."}`,
      `{"time":1510,"type":"word","start":100,"end":104,"value":"Then"}`,
      `not json`,
      `{"time":1,"type":"viseme","value":"p"}`,
    ].join("\n");
    const marks = parsePollyMarks(nd, text);
    expect(marks.filter((m) => m.type === "word").map((m) => [m.start, m.value])).toEqual([[0, "The"], [4, "top"], [23, "2"], [26, "Then"]]);
    expect(marks.find((m) => m.type === "sentence" && m.t === 1500)?.start).toBe(26);
    expect(wordAt(marks, 950)?.value).toBe("2");
    expect(wordAt(marks, 0)).toBeNull();
  });

  it("estimates marks for voices without them", () => {
    const text = "Lowest point at x equals 1. Rising after.";
    const marks = estimateWordMarks(text, 3000);
    const words = marks.filter((m) => m.type === "word");
    expect(words.map((w) => w.value)).toEqual(["Lowest", "point", "at", "x", "equals", "1", "Rising", "after"]);
    expect(words[0]!.t).toBe(0);
    expect(words.every((w, i) => i === 0 || w.t > words[i - 1]!.t)).toBe(true);
    expect(words.at(-1)!.t).toBeLessThan(3000);
    expect(marks.filter((m) => m.type === "sentence").map((m) => m.value)).toEqual(["Lowest point at x equals 1.", "Rising after."]);
    expect(estimateWordMarks("", 1000)).toEqual([]);
  });
});
