import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { savePages } from "./worker";

/** What the worker does with each request, in turn: the pages it saves, then "done", "full" or its line cut. */
let rounds: { saves: string[]; then: "done" | "full" | "cut" }[] = [];
let asked: string[][] = [];
const worker = {
  postMessage({ paths }: { paths: string[] }, [port]: [MessagePort]) {
    asked.push(paths);
    const { saves, then } = rounds.shift()!;
    for (const path of saves) port.postMessage({ type: "saved", path });
    if (then === "cut") port.close();
    else port.postMessage({ type: "done", full: then === "full" });
  },
};
const browser = { onLine: true, serviceWorker: { controller: worker } };

beforeEach(() => {
  asked = [];
  browser.onLine = true;
  vi.stubGlobal("caches", {});
  vi.stubGlobal("navigator", browser);
  // The pauses between two requests pass at once.
  vi.stubGlobal("setTimeout", (fn: () => void) => queueMicrotask(fn));
});
afterEach(() => vi.unstubAllGlobals());

describe("pages the worker saves", () => {
  it("asks again for what did not arrive, and for nothing else", async () => {
    rounds = [
      { saves: ["/a"], then: "done" },
      { saves: ["/b", "/c"], then: "done" },
    ];
    const heard: string[] = [];
    const end = await savePages(["/a", "/b", "/c"], (p) => heard.push(p));
    expect(asked).toEqual([
      ["/a", "/b", "/c"],
      ["/b", "/c"],
    ]);
    expect(heard).toEqual(["/a", "/b", "/c"]);
    expect(end).toEqual({ full: false });
  });

  it("goes on when the browser stopped the worker part way", async () => {
    rounds = [
      { saves: ["/a"], then: "cut" },
      { saves: ["/b"], then: "done" },
    ];
    await savePages(["/a", "/b"]);
    expect(asked).toEqual([["/a", "/b"], ["/b"]]);
  });

  it("stops after the third request, and at once when the device is full or offline", async () => {
    const nothing = { saves: [], then: "done" as const };
    rounds = [nothing, nothing, nothing, nothing];
    await savePages(["/a"]);
    expect(asked).toHaveLength(3);

    asked = [];
    rounds = [{ saves: [], then: "full" }];
    expect(await savePages(["/a"])).toEqual({ full: true });
    expect(asked).toHaveLength(1);

    asked = [];
    rounds = [nothing];
    browser.onLine = false;
    await savePages(["/a"]);
    expect(asked).toHaveLength(1);
  });
});
