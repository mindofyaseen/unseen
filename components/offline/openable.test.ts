import { presetById } from "@unseen/engine";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeCaches } from "./fakes";
import {
  addressOf,
  askedTour,
  lacking,
  savedDocFor,
  tourHref,
} from "./openable";
import { AUDIO_CACHE, saveTour, type SavedTour } from "./tourCache";

const doc = presetById("preset-cubic")!.doc;
const tour = (over: Partial<SavedTour>): SavedTour => ({
  key: "t1",
  title: "Cubic",
  savedAt: "2026-12-22T10:00:00Z",
  bytes: 1,
  steps: [],
  ...over,
});
const pages = (...paths: string[]) => new Map(paths.map((p) => [p, 1]));

describe("where a saved tour opens", () => {
  it("follows from its diagram, whatever page it was saved on", () => {
    expect(addressOf({ kind: "topic", id: "g9-math-lines" })).toBe(
      "/learn/g9-math-lines",
    );
    expect(addressOf({ kind: "preset", id: "p" })).toBe("/explore?preset=p");
    expect(addressOf({ kind: "library", id: "a b" })).toBe(
      "/explore?diagram=a%20b",
    );
    expect(addressOf({ kind: "job", id: "j" })).toBe("/explore?job=j");
    expect(addressOf({ kind: "equation", equations: ["x^2"] })).toBe(
      "/explore?local=1",
    );
  });

  it("asks for this copy and no other voice's", () => {
    const lesson = tourHref(tour({ href: "/learn/x" }));
    expect(lesson).toBe("/learn/x?tour=t1");
    const library = tourHref(tour({ href: "/explore?diagram=a" }));
    expect(library).toBe("/explore?diagram=a&tour=t1");
    expect(askedTour(new URL(library, "http://localhost").search)).toBe("t1");
  });
});

describe("whether a saved tour opens with no connection", () => {
  it("needs its page, and the page or the copy to hold its diagram", () => {
    const lesson = tour({ href: "/learn/x" });
    expect(lacking(lesson, pages("/learn/x"))).toBeNull();
    expect(lacking(lesson, pages("/explore"))).toBe("page");
    const builtIn = tour({ href: "/explore?preset=p" });
    expect(lacking(builtIn, pages("/explore"))).toBeNull();
    for (const href of [
      "/explore?diagram=a",
      "/explore?job=j",
      "/explore?local=1",
    ]) {
      expect(lacking(tour({ href }), pages("/explore"))).toBe("diagram");
      expect(lacking(tour({ href, doc }), pages("/explore"))).toBeNull();
      expect(lacking(tour({ href, doc }), pages())).toBe("page");
    }
  });

  it("does not trust an address that names no diagram, or a diagram that cannot be read", () => {
    expect(lacking(tour({}), pages("/explore"))).toBe("diagram");
    expect(lacking(tour({ href: "/explore" }), pages("/explore"))).toBe(
      "diagram",
    );
    const broken = { ...doc, space: null } as unknown as typeof doc;
    expect(
      lacking(
        tour({ href: "/explore?diagram=a", doc: broken }),
        pages("/explore"),
      ),
    ).toBe("diagram");
  });
});

describe("the diagram Explore asks for when it cannot be fetched", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the one kept with a tour of the same address", async () => {
    const caches = fakeCaches();
    vi.stubGlobal("caches", caches);
    await saveTour(
      await caches.open(AUDIO_CACHE),
      "t1",
      {
        title: "Cubic",
        href: "/explore?diagram=a",
        doc,
        source: { kind: "library", id: "a" },
        voice: "Ruth",
      },
      [],
      vi.fn(),
    );
    expect((await savedDocFor("?diagram=a"))?.id).toBe("preset-cubic");
    expect((await savedDocFor("?diagram=a&tour=t1"))?.id).toBe("preset-cubic");
    expect(await savedDocFor("?diagram=b")).toBeNull();
    expect(await savedDocFor("?job=a")).toBeNull();
    expect(await savedDocFor("")).toBeNull();
  });

  it("is null in a browser that keeps nothing", async () => {
    expect(await savedDocFor("?diagram=a")).toBeNull();
  });
});
