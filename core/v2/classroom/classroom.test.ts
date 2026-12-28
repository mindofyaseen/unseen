import { describe, expect, it } from "vitest";
import { describePoint, pointerSound } from "./pointer";
import { encodeQr, qrSvg } from "./qr";

const space = { dimensions: 2 as const, x: { min: -5, max: 5 }, y: { min: -5, max: 5 } };

describe("classroom laser pointer (1.10)", () => {
  it("says where the teacher points from the student's own place", () => {
    expect(describePoint([2, 2], space, [0, 0])).toMatch(/^Teacher points up and right, a little way, at x 2, y 2/);
    expect(describePoint([4, 4], space, [0, 0])).toMatch(/, far,/);
    expect(describePoint([0, 0], space, [0, 0.1])).toMatch(/right where you are/);
    expect(describePoint([1, 2], space, null)).toBe("Teacher points at x 1, y 2.");
  });
  it("pans to the side and rises with height", () => {
    expect(pointerSound([4, 0], space, [0, 0]).pan).toBeGreaterThan(0);
    expect(pointerSound([0, 5], space, null).hz).toBeGreaterThan(pointerSound([0, -5], space, null).hz);
  });
});

describe("QR join code (1.10)", () => {
  // Decoded with OpenCV's QRCodeDetector on 2026-12-28: the join link, "HELLO" and 150 bytes (version 8).
  it("picks the smallest version and draws the fixed patterns", () => {
    const q = encodeQr("https://preview-ovj3--unseen.amplify.app/join?code=123456");
    expect(q.size).toBe(q.version * 4 + 17);
    expect(q.version).toBe(4);
    // Finder corner and timing row.
    expect(q.modules[0]![0]).toBe(true);
    expect(q.modules[1]![1]).toBe(false);
    expect(q.modules[6]![8]).toBe(true);
    expect(q.modules[6]![9]).toBe(false);
    expect(encodeQr("x".repeat(150)).version).toBeGreaterThanOrEqual(7);
    expect(() => encodeQr("x".repeat(300))).toThrow();
  });
  it("is an SVG with a title", () => {
    expect(qrSvg("HELLO", "Join code 123456")).toContain("<title>Join code 123456</title>");
  });
});
