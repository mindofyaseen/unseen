import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deviceSetting } from "./store";

/** Just enough of a browser: a storage that can refuse, and window events. */
function browser(refuse = false) {
  const kept = new Map<string, string>();
  const on = new Map<string, Set<(e: unknown) => void>>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (refuse) throw new Error("denied");
      kept.set(k, v);
    },
  });
  vi.stubGlobal("addEventListener", (t: string, f: (e: unknown) => void) => {
    if (!on.has(t)) on.set(t, new Set());
    on.get(t)!.add(f);
  });
  vi.stubGlobal("removeEventListener", (t: string, f: (e: unknown) => void) =>
    on.get(t)?.delete(f),
  );
  return {
    kept,
    fire: (t: string, e: unknown) => on.get(t)?.forEach((f) => f(e)),
  };
}
const size = (raw: unknown) => (raw === "big" ? "big" : "small");

describe("a setting kept on this device", () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it("gives a valid value whatever was stored", () => {
    const b = browser();
    b.kept.set("k", '"huge"');
    expect(deviceSetting("k", size).load()).toBe("small");
    b.kept.set("k", "not json");
    expect(deviceSetting("k", size).load()).toBe("small");
    b.kept.set("k", '"big"');
    expect(deviceSetting("k", size).load()).toBe("big");
  });

  it("tells every listener, and another tab's change is read again", () => {
    const b = browser();
    const s = deviceSetting("k", size);
    const heard = vi.fn();
    const off = s.subscribe(heard);
    s.save("big");
    expect(heard).toHaveBeenCalledTimes(1);
    expect(b.kept.get("k")).toBe('"big"');
    b.kept.set("k", '"small"');
    b.fire("storage", { key: "other" });
    expect(s.load()).toBe("big");
    b.fire("storage", { key: "k" });
    expect(s.load()).toBe("small");
    off();
    s.save("big");
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("still works for the page when storage is refused", () => {
    browser(true);
    const s = deviceSetting("k", size);
    s.save("big");
    expect(s.load()).toBe("big");
  });
});
