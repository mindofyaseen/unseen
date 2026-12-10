import { describe, expect, it } from "vitest";
import { assertTactileDoc, decodeDocFromUrl, embedCode, embedUrl, encodeDocForUrl, SHARE_MAX_CHARS } from "./index";
import { parabola as raw } from "./fixtures";

const parabola = assertTactileDoc(raw);

describe("share and embed by link", () => {
  it("round trips a document through the URL text, including non ASCII", () => {
    const doc = { ...parabola, meta: { ...parabola.meta, title: "Parabola, y = x² (π)" } };
    const text = encodeDocForUrl(doc);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = decodeDocFromUrl(text);
    expect(back.ok && back.doc.meta.title).toBe("Parabola, y = x² (π)");
  });

  it("refuses damaged, invalid or oversized text without throwing", () => {
    expect(decodeDocFromUrl("not base64!").ok).toBe(false);
    expect(decodeDocFromUrl(encodeDocForUrl({ hello: 1 } as never)).ok).toBe(false);
    expect(decodeDocFromUrl("A".repeat(SHARE_MAX_CHARS + 1)).ok).toBe(false);
  });

  it("builds embed links and escaped frame code", () => {
    expect(embedUrl("https://x.test/", { preset: "a b" })).toBe("https://x.test/embed?preset=a%20b");
    expect(embedUrl("https://x.test", { topic: "t1" })).toBe("https://x.test/embed?topic=t1");
    expect(embedUrl("https://x.test", { doc: parabola })).toMatch(/^https:\/\/x\.test\/embed#doc=/);
    const code = embedCode("https://x.test", { preset: "p" }, 'A "quoted" <title>');
    expect(code).toContain('title="Hear this diagram: A &quot;quoted&quot; &lt;title>"');
  });
});
