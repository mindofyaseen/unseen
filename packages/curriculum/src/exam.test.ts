import { describe, expect, it } from "vitest";
import { EXAM_LIMITS, examDeadline, examItems, examSummary, spokenTimeLeft, topicOfPractice, withinTime } from "./exam";
import { TOPICS } from "./index";

describe("accessible tests", () => {
  const ids = TOPICS.slice(0, 3).map((t) => t.practice[0]!.id);

  it("builds the tasks in order and refuses unknown or repeated ids", () => {
    const items = examItems(ids)!;
    expect(items.map((i) => i.practiceId)).toEqual(ids);
    expect(items[0]!.prompt.length).toBeGreaterThan(5);
    expect(topicOfPractice(ids[0]!)?.id).toBe(items[0]!.topicId);
    expect(examItems([...ids, ids[0]!])).toBeNull();
    expect(examItems(["g99-made-up-p1"])).toBeNull();
    expect(examItems([])).toBeNull();
    expect(examItems(Array.from({ length: EXAM_LIMITS.maxItems + 1 }, (_, i) => `x${i}`))).toBeNull();
  });

  it("adds the extra time share and a short grace", () => {
    const start = new Date("2026-12-10T10:00:00Z");
    const end = examDeadline(start, 20, 50);
    expect(end.toISOString()).toBe("2026-12-10T10:30:00.000Z");
    expect(withinTime(new Date(end.getTime() + 20_000), end)).toBe(true);
    expect(withinTime(new Date(end.getTime() + 40_000), end)).toBe(false);
  });

  it("speaks the time left and the result", () => {
    expect(spokenTimeLeft(12 * 60_000)).toBe("12 minutes left.");
    expect(spokenTimeLeft(90_000)).toBe("1 minute and 30 seconds left.");
    expect(spokenTimeLeft(45_000)).toBe("45 seconds left.");
    expect(spokenTimeLeft(0)).toBe("Time is up.");
    const s = examSummary(ids, { [ids[0]!]: 100, [ids[1]!]: 50 });
    expect(s).toMatchObject({ answered: 2, of: 3, score: 50 });
    expect(s.say).toBe("You answered 2 of 3 tasks. Your score is 50 out of 100.");
  });
});
