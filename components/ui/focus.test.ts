import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusSoon } from "./focus";

let queue: (() => void)[] = [];
/** Let the browser draw some frames. */
const frames = (n: number) => {
  for (let i = 0; i < n; i++) queue.splice(0).forEach((draw) => draw());
};
beforeEach(() => {
  queue = [];
  vi.stubGlobal("requestAnimationFrame", (draw: () => void) => {
    queue.push(draw);
    return queue.length;
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("focus on something an update brings", () => {
  it("waits for a target that arrives after the next frame, and moves the focus once", () => {
    const heading = { focus: vi.fn() } as unknown as HTMLElement;
    let there: HTMLElement | null = null;
    focusSoon(() => there, { preventScroll: true });
    frames(3);
    there = heading;
    frames(5);
    expect(heading.focus).toHaveBeenCalledExactlyOnceWith({
      preventScroll: true,
    });
  });

  it("gives up after about a second, so it never takes the focus from someone who has moved on", () => {
    const heading = { focus: vi.fn() } as unknown as HTMLElement;
    let there: HTMLElement | null = null;
    focusSoon(() => there);
    frames(80);
    there = heading;
    frames(5);
    expect(heading.focus).not.toHaveBeenCalled();
  });
});
