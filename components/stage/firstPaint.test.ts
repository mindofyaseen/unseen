import { describe, expect, it } from "vitest";
import { FIRST_PAINT } from "./firstPaint";

/** What the script leaves on <html> for a page and the choices kept on the device. */
function opened(pathname: string, kept: Record<string, string> | null = {}) {
  const dataset: Record<string, string> = {};
  const run = new Function("document", "location", "localStorage", FIRST_PAINT);
  const blocked = new Proxy(
    {},
    {
      get() {
        throw new Error("storage is blocked");
      },
    },
  );
  run({ documentElement: { dataset } }, { pathname }, kept ?? blocked);
  return dataset;
}

const PAGES = ["/", "/explore", "/learn", "/learn/g9-math-lines", "/teacher"];

describe("the first paint", () => {
  it("opens every page in the dark on a first visit", () => {
    for (const page of PAGES) expect(opened(page)).toEqual({ world: "dark" });
  });

  it("opens every page on paper in light mode, so none changes by itself", () => {
    for (const page of PAGES)
      expect(opened(page, { "unseen.lights": "true" })).toEqual({
        lights: "on",
        world: "paper",
      });
  });

  it("keeps the Motion choice", () => {
    expect(opened("/learn", { "unseen.motion": "false" }).motion).toBe("off");
  });

  it("keeps the player in another site's page light, whatever is chosen here", () => {
    for (const lights of ["true", "false"])
      expect(
        opened("/embed", { "unseen.lights": lights, "unseen.motion": "false" }),
      ).toEqual({ world: "paper" });
  });

  it("still opens in the dark where storage is blocked", () => {
    expect(opened("/", null)).toEqual({ world: "dark" });
  });
});
