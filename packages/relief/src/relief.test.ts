import { describe, expect, it } from "vitest";
import { presetById } from "@unseen/engine";
import { cell, layoutTactile, type TactilePage } from "@unseen/braille";
import { DEFAULT_HEIGHTS, dashed, pageToStl, readBinaryStl, simplifyLine } from "./index";

const page = (items: TactilePage["items"]): TactilePage => ({ widthMm: 100, heightMm: 60, title: "test", items });

/** Signed volume of a closed, outward facing mesh (divergence theorem). */
function volume(vertices: [number, number, number][]): number {
  let v = 0;
  for (let i = 0; i < vertices.length; i += 3) {
    const [a, b, c] = [vertices[i]!, vertices[i + 1]!, vertices[i + 2]!];
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
}

/** Every directed edge has its reverse exactly once: closed and consistently oriented. */
function isClosed(vertices: [number, number, number][]): boolean {
  const key = (p: [number, number, number]) => p.map((v) => v.toFixed(4)).join(",");
  const edges = new Map<string, number>();
  for (let i = 0; i < vertices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const e = `${key(vertices[i + k]!)}>${key(vertices[i + ((k + 1) % 3)]!)}`;
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  }
  for (const [e, n] of edges) {
    const [a, b] = e.split(">");
    if (n !== 1 || edges.get(`${b}>${a}`) !== 1) return false;
  }
  return true;
}

describe("pageToStl", () => {
  it("makes a closed base plate of the page size", () => {
    const stl = pageToStl(page([]));
    const { count, vertices } = readBinaryStl(stl.bytes);
    expect(count).toBe(12);
    expect(stl.bytes.byteLength).toBe(84 + 12 * 50);
    expect(isClosed(vertices)).toBe(true);
    expect(volume(vertices)).toBeCloseTo(100 * 60 * DEFAULT_HEIGHTS.base, 2);
  });

  it("raises a Braille dot as a closed, outward facing solid of the right height", () => {
    const stl = pageToStl(page([{ kind: "braille", role: "label", at: [50, 30], text: cell("1") }]));
    const { vertices, normals } = readBinaryStl(stl.bytes);
    expect(isClosed(vertices)).toBe(true);
    expect(volume(vertices)).toBeGreaterThan(100 * 60 * DEFAULT_HEIGHTS.base);
    expect(stl.sizeMm[2]).toBeCloseTo(DEFAULT_HEIGHTS.base + DEFAULT_HEIGHTS.braille, 5);
    for (const n of normals) expect(Math.hypot(...n)).toBeCloseTo(1, 4);
  });

  it("is not mirrored: dot 1 is above dot 2 when seen from the top", () => {
    const stl = pageToStl(page([{ kind: "braille", role: "label", at: [50, 30], text: cell("12") }]));
    const { vertices } = readBinaryStl(stl.bytes);
    const tops = vertices.filter((v) => v[2] > DEFAULT_HEIGHTS.base + 0.5);
    // Page y 30 (dot 1) maps to print y 30, page y 32.5 (dot 2) to print y 27.5: dot 1 is higher.
    const upper = tops.filter((v) => v[1] > 29);
    const lower = tops.filter((v) => v[1] < 29);
    expect(upper.length).toBe(lower.length);
    expect(upper.reduce((s, v) => s + v[1], 0) / upper.length).toBeCloseTo(30, 1);
    expect(lower.reduce((s, v) => s + v[1], 0) / lower.length).toBeCloseTo(27.5, 1);
  });

  it("keeps landmarks taller than data lines and data lines taller than axes", () => {
    expect(DEFAULT_HEIGHTS.landmark).toBeGreaterThan(DEFAULT_HEIGHTS.data);
    expect(DEFAULT_HEIGHTS.data).toBeGreaterThan(DEFAULT_HEIGHTS.axis);
    expect(DEFAULT_HEIGHTS.braille).toBeGreaterThanOrEqual(0.6);
    expect(DEFAULT_HEIGHTS.braille).toBeLessThanOrEqual(1.2);
  });

  it("uses an element's relief height when the document gives one", () => {
    const stl = pageToStl(page([{ kind: "line", role: "data", style: "solid", width: 1.6, points: [[10, 10], [90, 50]], heightMm: 2.5 }]));
    expect(stl.sizeMm[2]).toBeCloseTo(DEFAULT_HEIGHTS.base + 2.5, 5);
  });

  it("prints a whole preset at a size and file size that suit a home printer", () => {
    const { graphic } = layoutTactile(presetById("fixture-parabola")!.doc, { paper: "print-small" });
    const stl = pageToStl(graphic);
    expect(stl.sizeMm[0]).toBe(170);
    expect(stl.sizeMm[1]).toBe(130);
    expect(stl.bytes.byteLength).toBeLessThan(8 * 1024 * 1024);
    const { vertices } = readBinaryStl(stl.bytes);
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const v of vertices) for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, v[k]!);
      hi[k] = Math.max(hi[k]!, v[k]!);
    }
    expect(lo).toEqual([0, 0, 0]);
    expect(hi[0]).toBeCloseTo(170, 3);
    expect(hi[1]).toBeCloseTo(130, 3);
  }, 30_000);
});

describe("line helpers", () => {
  it("drops points on a straight line", () => {
    expect(simplifyLine([[0, 0], [1, 0], [2, 0], [3, 0]], 0.05)).toEqual([[0, 0], [3, 0]]);
  });
  it("cuts dashes of the right length", () => {
    const parts = dashed([[0, 0], [20, 0]], [6, 3]);
    expect(parts).toHaveLength(3);
    expect(parts[0]![parts[0]!.length - 1]![0]).toBeCloseTo(6);
    expect(parts[1]![0]![0]).toBeCloseTo(9);
  });
});

describe("closed rings (F31)", () => {
  it("keeps a closed ring when it simplifies a line", () => {
    const ring: [number, number][] = Array.from({ length: 41 }, (_, i) => [10 * Math.cos((2 * Math.PI * i) / 40), 10 * Math.sin((2 * Math.PI * i) / 40)]);
    const out = simplifyLine(ring, 0.05);
    expect(out.length).toBeGreaterThan(20);
    expect(Math.hypot(out[0]![0] - out.at(-1)![0], out[0]![1] - out.at(-1)![1])).toBeLessThan(1e-9);
  });
});

describe("every preset as a print", () => {
  it("is written, however many corners it has, at its true height", () => {
    // The textures of the earth's layers have more corners than a function call takes as arguments.
    const doc = presetById("preset-earth-layers")!.doc;
    const { graphic } = layoutTactile(doc, { paper: "print-large" });
    const { bytes, triangles, sizeMm } = pageToStl(graphic);
    expect(triangles).toBeGreaterThan(50_000);
    expect(bytes.byteLength).toBe(84 + 50 * triangles);
    expect(sizeMm[2]).toBeCloseTo(readBinaryStl(bytes).vertices.reduce((top, v) => Math.max(top, v[2]), 0), 5);
  });
});
