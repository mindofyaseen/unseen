import { describe, expect, it } from "vitest";
import { MAX_ENCODED, MAX_STOPS, StudentTourSchema, encodeTour, playTour, readTourHash, stopLines, tourLink, type StudentTour } from "./studentTour";

const tour: StudentTour = {
  docId: "preset-projectile",
  title: "My  flight path",
  stops: [
    { at: [0, 0], note: "The ball starts on the ground." },
    { at: [11.47, 5.74], note: "The top of the path: 5.74 m high." },
  ],
};

describe("student tours", () => {
  it("round trips through a link and cleans plain text", () => {
    const link = tourLink("https://x.test", "/v2/tour-maker", tour);
    const read = readTourHash(new URL(link).hash);
    expect(read).toEqual({ ok: true, tour: { ...tour, title: "My flight path" } });
  });

  it("refuses bad tours", () => {
    expect(() => encodeTour({ ...tour, stops: [] })).toThrow();
    const many = Array.from({ length: MAX_STOPS + 1 }, (_, i) => ({ at: [i, i] as [number, number], note: "n" }));
    expect(StudentTourSchema.safeParse({ ...tour, stops: many }).success).toBe(false);
    expect(StudentTourSchema.safeParse({ ...tour, stops: [{ at: [0, 0], note: "x".repeat(201) }] }).success).toBe(false);
    expect(StudentTourSchema.safeParse({ ...tour, docId: "../evil" }).success).toBe(false);
    expect(StudentTourSchema.safeParse({ ...tour, extra: 1 }).success).toBe(false);
  });

  it("reads damaged hashes without throwing", () => {
    expect(readTourHash("#d=abc")).toBeNull();
    expect(readTourHash("#tour=")).toEqual({ ok: false, problem: "This tour link is damaged." });
    expect(readTourHash("#tour=%%%")).toMatchObject({ ok: false });
    expect(readTourHash("#tour=bm90IGpzb24")).toMatchObject({ ok: false });
    expect(readTourHash(`#tour=${"a".repeat(MAX_ENCODED + 1)}`)).toMatchObject({ ok: false });
    const wrong = btoa(JSON.stringify({ docId: "x" })).replace(/=+$/, "");
    expect(readTourHash(`#tour=${wrong}`)).toEqual({ ok: false, problem: "This tour link does not hold a tour Unseen can play." });
  });

  it("keeps unicode notes", () => {
    const t = { ...tour, title: "Angles", stops: [{ at: [1, 2] as [number, number], note: "Angle θ is 45°." }] };
    expect(readTourHash(`#tour=${encodeTour(t)}`)).toEqual({ ok: true, tour: t });
  });

  it("plays stop by stop", () => {
    expect([...playTour(tour)]).toEqual([
      ["Stop 1 of 2.", "The ball starts on the ground."],
      ["Stop 2 of 2.", "The top of the path: 5.74 m high.", "That is the end of the tour."],
    ]);
    expect(stopLines(tour, 1, true)[0]).toBe("Stop 2 of 2, at x 11.47, y 5.74.");
    expect(stopLines(tour, 5)).toEqual(["There is no stop 6."]);
  });
});
