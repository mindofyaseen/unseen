import { describe, expect, it } from "vitest";
import { VOICE_ROUTES, parseVoiceCommand } from "@unseen/engine";
import { PAGES } from "@/components/page/pages";
import { GROUPS, HELP, groupOf } from "./siteMap";

const linked = [
  ...GROUPS.flatMap(({ main, more }) => [main, ...more]),
  ...HELP,
];

describe("the names of the site", () => {
  it("offers five things to do, each by a name nobody has to guess", () => {
    expect(GROUPS.map(({ main }) => main.title)).toEqual([
      "Hear a graph",
      "Make a graph",
      "Lessons",
      "Join a class",
      "For teachers",
    ]);
  });

  it("links every page once, and says what you do there", () => {
    const hrefs = linked.map((p) => p.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect([...hrefs].sort()).toEqual(
      // Unseen 2.0 pages stand alone until the 3D UI wires them into the menu.
      [...new Set(Object.values(PAGES).map((p) => p.href).filter((h) => !h.startsWith("/v2/")))].sort(),
    );
    for (const { title, hint } of linked) {
      expect(hint, title).toMatch(/^[A-Z0-9].+\.$/);
      // One line under the name, read at a glance.
      expect(hint.length, title).toBeLessThanOrEqual(42);
      expect(title.length, title).toBeLessThanOrEqual(24);
      // A name says what you get. It never asks.
      expect(title + hint, title).not.toContain("?");
    }
  });

  it("opens every page by its own name when you ask by voice, and answers with it", () => {
    for (const { href, title } of linked) {
      if (href === PAGES.embed.href) continue;
      const route = VOICE_ROUTES.find((r) => r.href === href);
      expect(route?.label, title).toBe(title);
      expect(parseVoiceCommand(`open ${title.toLowerCase()}`), title).toEqual({
        kind: "navigate",
        route: route?.id,
      });
    }
  });

  it("knows where you are", () => {
    expect(groupOf("/")).toBe(-1);
    expect(groupOf("/explore")).toBe(0);
    expect(groupOf("/book")).toBe(1);
    expect(groupOf("/learn/g9-math-lines")).toBe(2);
    expect(groupOf("/learn/class/test/12")).toBe(3);
    expect(groupOf("/impact")).toBe(4);
    expect(groupOf("/voice")).toBe(-1);
  });
});
