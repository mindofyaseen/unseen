import { describe, expect, it } from "vitest";
import { Explorer } from "./explorer";
import { SpeechBridge } from "./speech";
import { curveDoc } from "./testdocs";

/** A live region without a browser: it keeps everything that was written into it. */
function region() {
  const written: string[] = [];
  let text = "";
  return {
    lang: "",
    written,
    get textContent() {
      return text;
    },
    set textContent(value: string) {
      text = value;
      written.push(value);
    },
  };
}
const soon = () => new Promise((r) => setTimeout(r, 60));

function bridge() {
  const polite = region();
  const assertive = region();
  const b = new SpeechBridge({ mode: "screen-reader", politeRegion: polite as unknown as HTMLElement, assertiveRegion: assertive as unknown as HTMLElement });
  return { b, polite, assertive };
}

describe("SpeechBridge with a screen reader", () => {
  it("writes each kind of message into its own region", async () => {
    const { b, polite, assertive } = bridge();
    b.say({ text: "Root at x equals 1", priority: "polite" });
    b.say({ text: "At x 1, y 0", priority: "assertive" });
    await soon();
    expect(polite.textContent).toBe("Root at x equals 1");
    expect(assertive.textContent).toBe("At x 1, y 0");
    expect(polite.lang).toBe("en");
  });

  it("clears the region first, so the same words are read again", async () => {
    const { b, assertive } = bridge();
    b.say({ text: "On f1", priority: "assertive" });
    await soon();
    b.repeat();
    await soon();
    expect(assertive.written).toEqual(["", "On f1", "", "On f1"]);
  });

  it("loses no message when two come at once", async () => {
    const { b, polite } = bridge();
    b.say({ text: "Marked 2, 0. 1 mark.", priority: "polite" });
    b.say({ text: "Root at x equals 2.", priority: "polite" });
    await soon();
    expect(polite.textContent).toBe("Marked 2, 0. 1 mark. Root at x equals 2.");
    b.say({ text: "Next.", priority: "polite" });
    await soon();
    expect(polite.textContent).toBe("Next.");
  });

  it("says nothing after it was detached, until it is asked to speak again", async () => {
    const { b, polite } = bridge();
    const e = new Explorer(curveDoc("x - 1"));
    b.attach(e);
    e.command({ type: "moveTo", x: 1 });
    b.detach();
    e.command({ type: "moveTo", x: 5 });
    e.command({ type: "moveTo", x: 1 });
    await soon();
    expect(polite.textContent).toBe("");
    b.say({ text: "Stopped.", priority: "polite" });
    await soon();
    expect(polite.textContent).toBe("Stopped.");
  });
});
