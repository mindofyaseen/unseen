import { describe, expect, it } from "vitest";
import { POINT_WORDS, SAY_MORE, pointFirst, pointFirstWords } from "./pointFirst";

describe("point first", () => {
  it("says a short message whole", () => {
    expect(pointFirst("Your plan has 3 parts.")).toEqual({ core: "Your plan has 3 parts.", rest: "" });
    expect(pointFirstWords(pointFirst("Well explained."))).toBe("Well explained.");
  });

  it("takes the first clause and keeps what follows for Say more", () => {
    const p = pointFirst("Your plan has 5 parts. The door lets students in and the shelf keeps every lesson file safe.");
    expect(p).toEqual({ core: "Your plan has 5 parts", rest: "The door lets students in and the shelf keeps every lesson file safe." });
    expect(pointFirstWords(p)).toBe(`Your plan has 5 parts. ${SAY_MORE}`);
  });

  it("stops at a comma or a colon, but never after one word", () => {
    expect(pointFirst("You said 2 of 3 points, add this one: a cache keeps copies close to the students.").core).toBe("You said 2 of 3 points");
    expect(pointFirst("Missing: a queue after the door, so a crowd of students waits in line calmly.").core).toBe("Missing: a queue after the door");
  });

  it("clips a long clause to six words and keeps the whole message as the rest", () => {
    const text = "The audio library lets every student hear lessons from a shelf far away today";
    const p = pointFirst(text);
    expect(p.core.split(" ")).toHaveLength(POINT_WORDS);
    expect(p.core).toBe("The audio library lets every student");
    expect(p.rest).toBe(text);
  });

  it("never cuts a part name in half", () => {
    const text = "First your students reach the Library front door and then the queue and the shelf hold the files";
    expect(pointFirst(text).core).toBe("First your students reach the Library");
    expect(pointFirst(text, ["Library front door"]).core).toBe("First your students reach the Library front door");
    // A name that starts after the cut stays out of the core.
    expect(pointFirst(text, ["the queue"]).core).toBe("First your students reach the Library");
  });

  it("joins spaces and does not split decimals", () => {
    expect(pointFirst("Latency   is 2.5 seconds for every student who listens far from the shelf now.").core).toBe("Latency is 2.5 seconds for every");
  });
});
