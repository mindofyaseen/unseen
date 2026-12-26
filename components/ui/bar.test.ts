import { describe, expect, it } from "vitest";
import { barAfter, barAt, type Bar } from "./bar";

/** The bar after each stop of a scroll that starts at the top of the page. */
const scroll = (...stops: number[]): Bar[] => {
  let now: [Bar, number] = ["top", 0];
  return stops.map((y) => (now = barAfter(y, now))[0]);
};

describe("the menu bar", () => {
  it("goes away as you read down", () => {
    expect(scroll(4, 20, 400, 900)).toEqual(["top", "away", "away", "away"]);
  });

  it("is back as soon as you scroll up a little, wherever you are", () => {
    expect(scroll(900, 895, 885)).toEqual(["away", "away", "over"]);
    expect(scroll(6000, 5980, 5960)).toEqual(["away", "over", "over"]);
  });

  it("goes again when you read on", () => {
    expect(scroll(900, 800, 804, 812)).toEqual([
      "away",
      "over",
      "over",
      "away",
    ]);
  });

  it("does not flicker under a trembling thumb", () => {
    expect(scroll(900, 892, 899, 891, 902)).toEqual(Array(5).fill("away"));
  });

  it("stands over a page that opens further down, and goes as you read on", () => {
    expect(barAt(0)).toEqual(["top", 0]);
    // A reload, Back, or a thumb that was faster than the script.
    const opened = barAt(1400);
    expect(opened[0]).toBe("over");
    expect(barAfter(1404, opened)[0]).toBe("over");
    expect(barAfter(1420, opened)[0]).toBe("away");
  });

  it("stands in its own place at the top of the page", () => {
    expect(scroll(900, 300, 0)).toEqual(["away", "over", "top"]);
    // A phone's page can be pulled past its top.
    expect(scroll(900, -30, 3)).toEqual(["away", "top", "top"]);
  });
});
