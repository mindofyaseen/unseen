import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { UNCLEAR_NOTE, assertDocumentStream, blockSentences, speakStream } from "../reader";
import { evaluateHandwriting, evaluateSegments, normalizeHints, parseWhatsApp, toDocumentStream, toHandwrittenBlocks } from "./index";

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8");
const roles = { "Sir Ahmed": "teacher", hina: "student", " سر احمد ": "teacher" } as const;

describe("WhatsApp: Android 12 hour", () => {
  const chat = parseWhatsApp(fixture("android-12h.txt"), { roles });

  it("reads month first from the file, the narrow space before PM and the byte order mark", () => {
    expect(chat).toMatchObject({ dateOrder: "mdy", dateOrderCertain: true, platform: "android", skippedLines: 0 });
    expect(chat.messages).toHaveLength(9);
    expect(chat.messages[0]).toMatchObject({ at: "2024-12-30T20:58:00", system: true, sender: "" });
    expect(chat.messages[3]).toMatchObject({ at: "2024-12-31T21:05:00", sender: "Sir Ahmed", role: "teacher", system: false });
  });

  it("joins multi line messages and finds system lines, media and links", () => {
    expect(chat.messages[3]!.text).toBe("Homework for tomorrow: exercise 2.3, questions 1 to 5.\nShow all working.\nUse the graph on page 41.");
    expect(chat.messages.filter((m) => m.system).map((m) => m.index)).toEqual([0, 1, 2, 8]);
    expect(chat.messages[4]).toMatchObject({ media: [{ kind: "image", file: "IMG-20241231-WA0003.jpg" }], text: "Board notes" });
    expect(chat.messages[5]).toMatchObject({ sender: "Bilal", role: "unknown", media: [{ kind: "omitted" }], text: "" });
    expect(chat.messages[6]).toMatchObject({ role: "student", links: ["https://example.org/notes"] });
    // "I left my book" is a message, not a system line.
    expect(chat.messages[7]).toMatchObject({ sender: "Hina", system: false, text: "I left my book at school" });
    expect(chat.messages[8]).toMatchObject({ at: "2024-12-31T23:40:00", text: "Bilal left" });
  });

  it("becomes a readable stream with a heading per day", () => {
    const s = toDocumentStream(chat, { id: "chat", title: "Class 9 Maths" });
    const headings = s.blocks.filter((b) => b.kind === "heading").map((b) => (b.kind === "heading" ? b.text : ""));
    expect(headings).toEqual(["Monday, 30 December 2024", "Tuesday, 31 December 2024"]);
    const text = speakStream(s).lines.map((l) => l.text);
    expect(text).toContain("Sir Ahmed at 9:05 PM: Homework for tomorrow: exercise 2.3, questions 1 to 5.");
    expect(text).toContain("Note: Sir Ahmed sent a photo, IMG-20241231-WA0003.jpg at 9:06 PM.");
    expect(text).toContain("Note: Bilal sent a file that is not in the export at 9:07 PM.");
    expect(text.some((t) => t.startsWith("Group note at 8:58 PM: Messages and calls are end-to-end encrypted."))).toBe(true);
  });
});

describe("WhatsApp: Android 24 hour, iOS and Urdu", () => {
  it("reads day first 24 hour exports", () => {
    const chat = parseWhatsApp(fixture("android-24h.txt"));
    expect(chat).toMatchObject({ dateOrder: "dmy", dateOrderCertain: true });
    expect(chat.messages.map((m) => m.at)).toEqual(["2024-12-31T21:05:00", "2024-12-31T21:06:00", "2025-01-01T07:30:00", "2025-01-01T07:31:00"]);
    expect(chat.messages[1]!.media).toEqual([{ kind: "audio", file: "PTT-20241231-WA0004.opus" }]);
    expect(chat.messages[3]).toMatchObject({ system: true, text: "Hina changed the group description" });
  });

  it("reads iOS brackets, seconds, left to right marks and attachments", () => {
    const chat = parseWhatsApp(fixture("ios.txt"), { roles });
    expect(chat).toMatchObject({ platform: "ios", dateOrder: "dmy" });
    expect(chat.messages).toHaveLength(6);
    expect(chat.messages[0]).toMatchObject({ system: true, sender: "", at: "2024-12-31T21:05:12" });
    expect(chat.messages[1]).toMatchObject({ sender: "Sir Ahmed", role: "teacher", text: "Please solve 2x + 3 = 13 before class." });
    expect(chat.messages[2]!.media).toEqual([{ kind: "image", file: "00000012-PHOTO-2024-12-31-21-06-02.jpg" }]);
    expect(chat.messages[2]!.text).toBe("");
    expect(chat.messages[3]!.media).toEqual([{ kind: "audio" }]);
    expect(chat.messages[4]).toMatchObject({ system: true, text: "Sir Ahmed added Sara" });
    expect(chat.messages[5]).toMatchObject({ at: "2025-01-01T08:00:00", text: "Thank you, sir.\nIt was clear." });
  });

  it("keeps Urdu text whole and uses the option when the dates could go either way", () => {
    const chat = parseWhatsApp(fixture("urdu.txt"), { roles });
    expect(chat).toMatchObject({ dateOrder: "dmy", dateOrderCertain: false });
    expect(chat.messages[0]).toMatchObject({ sender: "سر احمد", role: "teacher", text: "کل کا ہوم ورک: سوال 1 سے 5 تک۔", at: "2025-01-05T18:15:00" });
    expect(chat.messages[1]!.text).toBe("جی سر، شکریہ");
    expect(chat.messages[3]!.text).toBe("Sir, page 41 ka graph samajh nahi aya.\nدوسری لائن");
    expect(parseWhatsApp(fixture("urdu.txt"), { dateOrder: "mdy" }).messages[0]!.at).toBe("2025-05-01T18:15:00");
    expect(() => parseWhatsApp("", { dateOrder: "ymd" as never })).toThrow();
  });

  it("counts lines it cannot place and caps long chats", () => {
    const chat = parseWhatsApp("hello\n" + fixture("android-24h.txt"), { maxMessages: 2 });
    expect(chat.skippedLines).toBe(3);
    expect(chat.truncated).toBe(true);
    expect(chat.messages).toHaveLength(2);
    expect(toDocumentStream(chat, { id: "c" }).blocks.at(-1)).toMatchObject({ kind: "prose", id: "more" });
    expect(toDocumentStream(parseWhatsApp("not a chat"), { id: "c" }).blocks).toHaveLength(1);
  });
});

describe("handwriting", () => {
  it("turns photo hints into a rotation and a contrast boost with reasons", () => {
    expect(normalizeHints({ width: 3000, height: 4000, exifOrientation: 6, meanLuma: 40, contrast: 0.08 })).toMatchObject({
      rotateDegrees: 90,
      mirror: false,
      boostContrast: true,
    });
    const plain = normalizeHints({ width: 3000, height: 4000, exifOrientation: 1, meanLuma: 150, contrast: 0.3 });
    expect(plain).toEqual({ rotateDegrees: 0, mirror: false, boostContrast: false, reasons: [] });
    expect(normalizeHints({ width: 4000, height: 3000 }).reasons[0]).toMatch(/on its side/);
    expect(normalizeHints({ width: 3000, height: 4000, exifOrientation: 7 })).toMatchObject({ rotateDegrees: 270, mirror: true });
    expect(() => normalizeHints({ width: 0, height: 10 })).toThrow();
  });

  it("flags messy parts honestly and never changes the words", () => {
    const out = evaluateSegments([
      { text: "2x + 3 = 13", confidence: 0.92 },
      { text: "so x = 5", confidence: 0.41 },
      { text: "l|~~|", confidence: 0.9 },
      { text: "��?? ab" },
      { text: "xبy = 2" },
      { text: "  " },
      { text: "Area = πr²" },
      { text: "جواب 5 ہے" },
    ]);
    expect(out.map((e) => e.needsReview)).toEqual([false, true, true, true, true, true, false, false]);
    expect(out[1]!.reasons).toEqual(["low_confidence"]);
    expect(out[2]!.reasons).toContain("garbage");
    expect(out[3]!.reasons).toContain("unknown_characters");
    expect(out[4]!.reasons).toEqual(["mixed_scripts"]);
    expect(out[5]!.reasons).toEqual(["empty"]);
    expect(out[1]!.spoken).toBe(UNCLEAR_NOTE);
    expect(out[1]!.text).toBe("so x = 5");
    expect(out[0]!.spoken).toBe("2x + 3 = 13");
  });

  it("evaluates a page reading and builds handwritten note blocks the reader speaks", () => {
    const evaluated = evaluateHandwriting({ title: "My notes", blocks: [{ kind: "text", text: "Roots are 2 and 3" }, { kind: "text", text: "~~~" }] });
    const blocks = toHandwrittenBlocks(evaluated, "hw");
    expect(blocks).toMatchObject([
      { kind: "handwritten_note", id: "hw-1", confidence: 1, needsReview: false },
      { kind: "handwritten_note", id: "hw-2", confidence: 0, needsReview: true, text: "~~~" },
    ]);
    const s = assertDocumentStream({ id: "hw", title: "My notes", blocks });
    expect(blockSentences(s.blocks[0]!).map((x) => x.text)).toEqual(["Handwritten note.", "Roots are 2 and 3"]);
    expect(blockSentences(s.blocks[1]!).map((x) => x.text)).toEqual(["Handwritten note.", UNCLEAR_NOTE]);
  });
});
