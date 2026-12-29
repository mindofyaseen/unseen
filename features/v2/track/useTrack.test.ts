import { describe, expect, it } from "vitest";
import { QUESTIONS, answer, newTrack, saveTrack } from "@/core/v2/cloud/track";
import { questionLine, readStored } from "./useTrack";

describe("track hook helpers", () => {
  it("reads saved state and falls back on damage", () => {
    const s = answer(newTrack(), QUESTIONS[0]!.id, 0).state;
    expect(readStored(saveTrack(s))).toEqual(s);
    expect(readStored(null)).toEqual(newTrack());
    expect(readStored("{not json")).toEqual(newTrack());
    expect(readStored(JSON.stringify({ session: 0 }))).toEqual(newTrack());
  });

  it("says the question with its place and choices", () => {
    const q = QUESTIONS[0]!;
    const line = questionLine(q, 1, 5);
    expect(line.startsWith(`Question 1 of 5. ${q.question}`)).toBe(true);
    for (const c of q.choices) expect(line).toContain(c);
  });
});
