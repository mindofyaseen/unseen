import { describe, expect, it } from "vitest";
import { ASSISTANT_HELP, ASSISTANT_LINES } from "./assistant";
import { SOUND_CHANGES } from "./soundprofile";
import { ASSISTANT_HELP_EN, toUrdu, translateSpeech } from "./urdu";
import { ASSISTANT_HELP_URDU, URDU_PAGE_NAMES, urduReply } from "./urdureplies";
import { VOICE_CHANGES, VOICE_ROUTES, confirmAction } from "./voicecommands";
import { languageOfChange } from "./voices";

const urduScript = /[\u0600-\u06FF]/;
const latinWords = /\b[A-Za-z]{3,}\b/;

describe("assistant and voice replies in Urdu (ADR-062)", () => {
  it("keeps the copied help text identical to the assistant's", () => {
    expect(ASSISTANT_HELP_EN).toBe(ASSISTANT_HELP);
    expect(toUrdu(ASSISTANT_HELP)).toBe(ASSISTANT_HELP_URDU);
  });

  it("says every fixed assistant line fully in Urdu", () => {
    for (const line of Object.values(ASSISTANT_LINES)) {
      const ur = toUrdu(line);
      expect(ur, line).toMatch(urduScript);
      expect(ur.replace(/hyperbola/g, ""), line).not.toMatch(latinWords);
    }
  });

  it("knows only whole sentences of its table", () => {
    for (const s of ["constructor", "toString", "Opening constructor.", "__proto__"]) expect(urduReply(s), s).toBeNull();
  });

  it("names every page in Urdu when opening it", () => {
    // Pages added since 2026-12-28 have no Urdu name until a native speaker reviews one; they keep the English name.
    const englishForNow = new Set(["Help", "Accessibility", "Terms of use", "Layered lab", "Chemistry lab", "Syllabus", "Offline tours of a level", "Classroom tools", "Teacher kit", "Check a shared diagram", "Workload recorder", "What it costs", "Site tour", "Document reader", "Math scratchpad", "AWS Playground by Ear", "Lights Out", "Cloud practice track", "Tour maker", "Start here", "Three minute demo", "Homework desk", "Cloud studio"]);
    for (const r of VOICE_ROUTES) {
      const name = englishForNow.has(r.label) ? r.label : URDU_PAGE_NAMES[r.label];
      expect(name, r.label).toBeDefined();
      expect(toUrdu(confirmAction({ kind: "navigate", route: r.id }))).toBe(`${name} کھول رہے ہیں۔`);
    }
  });

  it("confirms every sound and voice change in Urdu", () => {
    for (const change of SOUND_CHANGES) expect(toUrdu(confirmAction({ kind: "setSound", change })), change).toMatch(urduScript);
    for (const change of VOICE_CHANGES) {
      // A change of language is confirmed in the new language, any other one in Urdu.
      const language = languageOfChange(change) ?? "ur";
      const said = translateSpeech(confirmAction({ kind: "setVoice", change }), language);
      if (language === "en") expect(said).toBe("Speaking English.");
      else expect(said, change).not.toMatch(/speaking|speed|setting/i);
    }
    // "Speaking Hindi." is no promise to speak Urdu.
    expect(toUrdu("Speaking Hindi.")).toBe("Speaking Hindi.");
    expect(toUrdu(confirmAction({ kind: "askTutor", question: "x" }))).toBe("ٹیوٹر سے پوچھ رہے ہیں۔");
  });

  it("keeps a lesson title as it is and joins a compound reply", () => {
    const opening = confirmAction({ kind: "openTopic", topic: "g9-math-quadratic-graphs", title: "Quadratic graphs" });
    expect(toUrdu(opening)).toBe("سبق کھول رہے ہیں: Quadratic graphs۔");
    expect(toUrdu(`${ASSISTANT_LINES.pickingUp} ${opening}`)).toBe("وہیں سے شروع کر رہے ہیں جہاں آپ نے چھوڑا تھا۔ سبق کھول رہے ہیں: Quadratic graphs۔");
  });

  it("leaves English alone, other languages unchanged by these tables, and unknown sentences to the usual path", () => {
    expect(translateSpeech(ASSISTANT_LINES.notUnderstood, "en")).toBe(ASSISTANT_LINES.notUnderstood);
    expect(translateSpeech("Asking the tutor.", "fr")).not.toMatch(urduScript);
    expect(toUrdu("Opening the moon.")).not.toBe("the moon کھول رہے ہیں۔");
    expect(toUrdu("Vertex at 2, -1")).toBe("راس، 2، منفی 1 پر");
  });
});
