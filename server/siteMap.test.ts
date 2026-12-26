import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TOPICS } from "@unseen/curriculum";
import { VOICE_ROUTES } from "@unseen/engine";
import { PAGES } from "@/components/page/pages";
import { STEPS, pageOf, pageSummary, type PageId } from "./siteMap";

const SITE = join(process.cwd(), "app", "(site)");

/** Every address under app/(site) that has a page, with its folder names in brackets as they are. */
function addresses(folder = SITE, at = ""): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? addresses(join(folder, f.name), `${at}/${f.name}`) : f.name === "page.tsx" ? [at || "/"] : [],
  );
}

const example = (address: string) => address.replace("[topic]", TOPICS[0]!.id).replace("[id]", "0b6f2c1e-1111-4222-8333-444455556666");

/** The code of a folder without its tests. */
function source(folder: string): string {
  if (!existsSync(folder)) return "";
  return readdirSync(folder, { withFileTypes: true })
    .map((f) => (f.isDirectory() ? source(join(folder, f.name)) : /\.tsx?$/.test(f.name) && !f.name.includes(".test.") ? readFileSync(join(folder, f.name), "utf8") : ""))
    .join("\n");
}

describe("site map", () => {
  it("has a summary for every page of the site and none for an address without a page", () => {
    const found = addresses();
    expect(found.length).toBeGreaterThanOrEqual(20);
    for (const a of found) expect(pageSummary(example(a)), a).toMatch(/Press V to give a voice command/);
    expect(new Set(found.map((a) => pageOf(example(a))))).toEqual(new Set(Object.keys(STEPS)));
    for (const a of ["/nowhere", "/reference/explore", "/learn/not-a-topic", "/embed", "/learn/class/test", ""]) expect(pageSummary(a), a).toBeNull();
  });

  it("covers every page a voice command can open", () => {
    for (const r of VOICE_ROUTES) expect(pageOf(r.href), r.id).not.toBeNull();
  });

  it("names only controls that are on the page", () => {
    const shared = source(join(process.cwd(), "components"));
    const folder: Partial<Record<PageId, string>> = { home: "", topic: "learn/[topic]", studyClass: "learn/class", test: "learn/class/test" };
    for (const [id, steps] of Object.entries(STEPS) as [PageId, string[]][]) {
      const code = source(join(SITE, folder[id] ?? PAGES[id as keyof typeof PAGES].href)) + shared;
      for (const [, name] of steps.join(" ").matchAll(/\[(.+?)\]/g)) expect(code.includes(name!), `${id}: "${name}"`).toBe(true);
    }
  });

  it("speaks the topic's own title and no brackets or symbols", () => {
    const text = pageSummary("/learn/g11-math-hyperbola")!;
    expect(text).toMatch(/^The hyperbola x squared/);
    for (const a of addresses()) expect(pageSummary(example(a)), a).not.toMatch(/[[\]^]/);
    expect(pageSummary("/")).toBe("Unseen. A website for blind students. It turns graphs into sound, Braille and 3D prints. Press Hear this graph to hear a curve. A higher sound is a higher point. The main menu opens every page. Press V to give a voice command, or say help.");
  });
});
