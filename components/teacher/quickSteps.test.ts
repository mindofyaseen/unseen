import { describe, expect, it } from "vitest";
import { nextStep, progressWords, quickSteps, shareText } from "./quickSteps";

const base = { signedIn: true, homework: 0, copied: false, liveOpen: false };

describe("quickSteps", () => {
  it("asks a signed out teacher to sign in first", () => {
    const steps = quickSteps({ ...base, signedIn: false, homework: 3 });
    expect(steps.map((s) => s.id)).toEqual(["sign_in"]);
    expect(nextStep(steps)?.target).toBe("sign_in");
    expect(progressWords(steps)).toBe("0 of 1 done. Next: Sign in.");
  });

  it("gives the four steps in order with their sections", () => {
    const steps = quickSteps(base);
    expect(steps.map((s) => s.title)).toEqual([
      "Pick a lesson diagram",
      "Set it as homework",
      "Share the code",
      "Open a live class",
    ]);
    expect(steps.map((s) => s.target)).toEqual([
      "library",
      "homework",
      "homework",
      "live",
    ]);
  });

  const cases: [Partial<typeof base>, boolean[], string][] = [
    [
      {},
      [false, false, false, false],
      "0 of 4 done. Next: Pick a lesson diagram.",
    ],
    [
      { copied: true },
      [false, false, false, false],
      "0 of 4 done. Next: Pick a lesson diagram.",
    ],
    [
      { liveOpen: true },
      [false, false, false, true],
      "1 of 4 done. Next: Pick a lesson diagram.",
    ],
    [
      { homework: 1 },
      [true, true, false, false],
      "2 of 4 done. Next: Share the code.",
    ],
    [
      { homework: 2, liveOpen: true },
      [true, true, false, true],
      "3 of 4 done. Next: Share the code.",
    ],
    [
      { homework: 1, copied: true },
      [true, true, true, false],
      "3 of 4 done. Next: Open a live class.",
    ],
    [
      { homework: 1, copied: true, liveOpen: true },
      [true, true, true, true],
      "4 of 4 done. You are ready to teach.",
    ],
  ];
  it.each(cases)("with %o marks done %o", (change, done, words) => {
    const steps = quickSteps({ ...base, ...change });
    expect(steps.map((s) => s.done)).toEqual(done);
    expect(progressWords(steps)).toBe(words);
  });

  it("covers every combination without claiming a share before a homework", () => {
    for (const homework of [0, 1])
      for (const copied of [false, true])
        for (const liveOpen of [false, true]) {
          const steps = quickSteps({
            signedIn: true,
            homework,
            copied,
            liveOpen,
          });
          const [library, set, share, live] = steps.map((s) => s.done);
          expect(library).toBe(homework > 0);
          expect(set).toBe(homework > 0);
          expect(share).toBe(homework > 0 && copied);
          expect(live).toBe(liveOpen);
          expect(nextStep(steps)?.id ?? null).toBe(
            steps.find((s) => !s.done)?.id ?? null,
          );
        }
  });

  it("returns no next step when all are done", () => {
    expect(
      nextStep(
        quickSteps({ ...base, homework: 1, copied: true, liveOpen: true }),
      ),
    ).toBeNull();
  });
});

describe("shareText", () => {
  it("names the code and the homework page", () => {
    expect(shareText("ABC123", "https://unseen.example")).toBe(
      "Homework code ABC123. Open https://unseen.example/homework and type the code.",
    );
  });
});
