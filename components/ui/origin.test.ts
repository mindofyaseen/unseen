import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { howLeft, leavePage, wayBack } from "./origin";

const kept = new Map<string, string>();
const link = (href: string) =>
  ({ getAttribute: () => href }) as unknown as HTMLAnchorElement;
let page: HTMLAnchorElement[] = [];

/** Open a page: its address, its title and the links on it. */
function open(address: string, title: string, links: HTMLAnchorElement[] = []) {
  const [pathname, search] = address.split(/(?=\?)/);
  page = links;
  vi.stubGlobal("location", { pathname, search: search ?? "" });
  vi.stubGlobal("document", { title, querySelectorAll: () => page });
}
const task = () => JSON.parse(kept.get("unseen.task") ?? "null");

describe("where the learner came from", () => {
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal("scrollY", 640.4);
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("remembers which of several equal links was used, and the scroll, for that exact address", () => {
    const [title, button] = [
      link("/explore?diagram=a"),
      link("/explore?diagram=a"),
    ];
    open("/library?q=waves", "Library: Unseen", [
      title,
      link("/learn"),
      button,
    ]);
    leavePage(button);
    expect(howLeft()).toEqual({ href: "/explore?diagram=a", index: 1, y: 640 });
    open("/library?q=other", "Library: Unseen");
    expect(howLeft()).toBeNull();
  });

  it("keeps the task through detours, and names it without the site's name", () => {
    open("/learn/g9-cubic", "Cubic graphs: y = x³: Learn on Unseen", [
      link("/voice"),
    ]);
    leavePage(page[0]);
    expect(task()).toEqual({
      href: "/learn/g9-cubic",
      title: "Cubic graphs: y = x³",
    });
    open("/voice", "Voice settings: Unseen", [link("/offline")]);
    leavePage(page[0]);
    expect(task().href).toBe("/learn/g9-cubic");
    open("/", "Unseen: hear a graph, feel its shape", [link("/voice")]);
    leavePage(page[0]);
    expect(task()).toEqual({ href: "/", title: "the film" });
  });

  it("works when the page was left by voice, with no link", () => {
    open("/explore", "Hear a graph: Unseen");
    leavePage();
    expect(howLeft()).toEqual({ href: null, index: -1, y: 640 });
    expect(task().title).toBe("Hear a graph");
  });
});

describe("the page that opens as it was left", () => {
  it("is the one Back leads to, once", () => {
    const back = wayBack();
    expect(back.arrived("/learn/a", "/learn/a")).toBe(false);
    back.leadsTo("/learn");
    expect(back.arrived("/learn", "/learn")).toBe(true);
    expect(back.arrived("/learn/a", "/learn/a")).toBe(false);
  });

  it("is still that one when Back is pressed before the new page has got here", () => {
    const back = wayBack();
    back.leadsTo("/learn");
    // The page Back was pressed on arrives late: the browser is no longer there.
    expect(back.arrived("/learn/a", "/learn")).toBe(false);
    expect(back.arrived("/learn", "/learn")).toBe(true);
  });

  it("is not a page reached some other way later", () => {
    const back = wayBack();
    // Back inside one page, for example from a part of it.
    back.leadsTo("/learn");
    expect(back.arrived("/explore", "/explore")).toBe(false);
    expect(back.arrived("/learn", "/learn")).toBe(false);
  });
});
