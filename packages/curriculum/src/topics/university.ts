import { graph, mark, topic } from "../build";
import type { Topic } from "../types";

/** University first year: calculus, signals, limits and algorithm analysis. */

const L = "university" as const;
const r4 = (n: number) => Math.round(n * 10000) / 10000;

export function university(): Topic[] {
  const squarePeak = (4 / Math.PI) * (1 - 1 / 3 + 1 / 5);

  return [
    topic({
      id: "u-math-taylor-series",
      level: L,
      subject: "math",
      title: "Taylor series: approximating sin x",
      aliases: ["taylor series", "maclaurin series", "power series", "approximation", "series expansion"],
      objectives: ["Hear sin x and its cubic Taylor polynomial together.", "Hear where the approximation is good and where it fails."],
      study: [
        "Near 0, sin x is approximated by its Taylor polynomial x minus x cubed over 6.",
        "Listen to both curves at once. Close to 0 they sound the same. Past about 2 in either direction they pull apart: the polynomial runs off while sine keeps waving.",
        "Adding more terms, x to the 5 over 120 and so on, makes the match good over a wider range.",
      ],
      doc: graph({
        id: "u-math-taylor-series",
        title: "sin x and x - x^3/6",
        subject: "math.calculus",
        x: { min: -4, max: 4 },
        y: { min: -3, max: 3 },
        grid: 1,
        derive: false,
        curves: [
          { id: "s", expr: "sin(x)", label: "sine of x" },
          { id: "p", expr: "x - x^3/6", label: "Taylor polynomial x minus x cubed over 6" },
        ],
        landmarks: [
          mark("origin", "custom", [0, 0], "The origin: both curves agree exactly here.", ["s", "p"]),
          mark("s-top", "max", [r4(Math.PI / 2), 1], "The top of sine at pi over 2. The polynomial is close: about 0.92.", ["s"]),
          mark("p-top", "max", [r4(Math.SQRT2), r4(Math.SQRT2 - Math.SQRT2 ** 3 / 6)], "The polynomial's top at root 2, about 0.94.", ["p"]),
        ],
        summary: "sin x and its cubic Taylor polynomial. They agree near 0 and separate beyond about 2.",
      }),
      practice: [
        { kind: "find", prompt: "Find where the two curves agree exactly.", landmark: "origin" },
        { kind: "find", prompt: "Find the top of the sine curve.", landmark: "s-top" },
      ],
    }),
    topic({
      id: "u-math-fourier-series",
      level: L,
      subject: "math",
      title: "Fourier series: building a square wave",
      aliases: ["fourier series", "fourier", "square wave", "harmonics", "signals"],
      objectives: ["Hear a square wave built from three sine waves.", "Find the overshoot near each jump."],
      study: [
        "A square wave can be built by adding sine waves: 4 over pi times sine x plus sine 3 x over 3 plus sine 5 x over 5 and so on.",
        "Here only three terms are used. The wave is flat on top with ripples, and jumps through zero at pi.",
        `At pi over 2 the sum is about ${r4(squarePeak).toFixed(2)}, a little above 1. More terms flatten the ripples, but a small overshoot near each jump never goes away: the Gibbs phenomenon.`,
      ],
      doc: graph({
        id: "u-math-fourier-series",
        title: "Three term Fourier sum of a square wave",
        subject: "math.signals",
        x: { min: 0, max: r4(2 * Math.PI) },
        y: { min: -1.5, max: 1.5 },
        grid: 1,
        derive: false,
        curves: [{ id: "f", expr: "4/pi*(sin(x) + sin(3x)/3 + sin(5x)/5)", label: "partial Fourier sum" }],
        landmarks: [
          mark("mid-top", "custom", [r4(Math.PI / 2), r4(squarePeak)], "Middle of the top half at pi over 2.", ["f"]),
          mark("jump", "root", [r4(Math.PI), 0], "The jump through zero at pi.", ["f"]),
          mark("mid-bottom", "custom", [r4((3 * Math.PI) / 2), r4(-squarePeak)], "Middle of the bottom half at 3 pi over 2.", ["f"]),
        ],
        summary: "A square wave approximated by three sine terms. High from 0 to pi, low from pi to 2 pi, with ripples.",
      }),
      practice: [
        { kind: "find", prompt: "Find the jump through zero.", landmark: "jump" },
        { kind: "mark", prompt: "Mark the middle of the high part and of the low part.", landmarks: ["mid-top", "mid-bottom"] },
      ],
    }),
    topic({
      id: "u-physics-damped-oscillation",
      level: L,
      subject: "physics",
      title: "Damped oscillations",
      aliases: ["damping", "damped oscillation", "damped harmonic motion", "decay envelope"],
      objectives: ["Hear an oscillation die away.", "Hear how the damping constant changes how fast it fades."],
      study: [
        "Real oscillators lose energy. The motion x equals e to the minus gamma t times cos 2 t swings like a cosine inside a shrinking envelope.",
        "Here gamma is 0.3. It starts at 1 and passes through zero first at pi over 4, about 0.79 seconds.",
        "Make gamma smaller and the swings last longer. Make it bigger and they die quickly.",
      ],
      doc: graph({
        id: "u-physics-damped-oscillation",
        title: "x = e^(-gamma t) cos(2t)",
        subject: "physics.oscillations",
        x: { min: 0, max: 12, label: "time", unit: "s" },
        y: { min: -1.2, max: 1.2, label: "displacement" },
        grid: 1,
        derive: false,
        params: [{ id: "g", label: "damping constant gamma", value: 0.3, min: 0.05, max: 1, step: 0.05 }],
        curves: [{ id: "x", expr: "exp(-g*x)*cos(2x)", label: "displacement" }],
        landmarks: [
          mark("start", "max", [0, 1], "Start: displacement 1.", ["x"]),
          mark("zero1", "root", [r4(Math.PI / 4), 0], "First pass through zero at pi over 4 seconds.", ["x"]),
        ],
        summary: "A damped oscillation, starting at 1 and fading with damping constant 0.3.",
      }),
      practice: [
        { kind: "find", prompt: "Find the first pass through zero.", landmark: "zero1" },
        { kind: "set", prompt: "Make the swings last longer: set gamma to 0.1.", values: { g: 0.1 } },
      ],
    }),
    topic({
      id: "u-math-limits",
      level: L,
      subject: "math",
      title: "Limits: sin x / x as x approaches 0",
      aliases: ["limits", "limit", "sinc", "continuity", "removable discontinuity"],
      objectives: ["Hear the curve approach 1 from both sides of 0.", "Find the hole at x = 0 and the roots at plus and minus pi."],
      study: [
        "sin x over x is undefined at x equals 0, because it would be 0 over 0.",
        "But as x approaches 0 from either side, the value approaches 1. So the limit is 1, and the graph has a single missing point, a hole, at 0 comma 1.",
        "Away from 0 the curve waves with shrinking height, crossing zero at every multiple of pi.",
      ],
      doc: graph({
        id: "u-math-limits",
        title: "y = sin(x)/x",
        subject: "math.calculus",
        x: { min: -15, max: 15 },
        y: { min: -0.5, max: 1.2 },
        grid: 1,
        derive: false,
        curves: [
          { id: "left", expr: "sin(x)/x", label: "left of zero", domain: [-15, -0.05] },
          { id: "right", expr: "sin(x)/x", label: "right of zero", domain: [0.05, 15] },
        ],
        extra: [{ id: "hole", type: "point", at: [0, 1], label: "hole at 0 comma 1", style: "hollow" }],
        landmarks: [
          mark("hole-lm", "custom", [0, 1], "The hole at 0 comma 1. The limit is 1 but the function is undefined here.", ["hole"]),
          mark("root-minus", "root", [r4(-Math.PI), 0], "Root at minus pi.", ["left"]),
          mark("root-plus", "root", [r4(Math.PI), 0], "Root at pi.", ["right"]),
        ],
        summary: "sin x over x. It approaches 1 at 0, where there is a hole, and crosses zero at every multiple of pi.",
      }),
      practice: [
        { kind: "find", prompt: "Find the hole where the limit is 1.", landmark: "hole-lm" },
        { kind: "mark", prompt: "Mark the roots closest to zero.", landmarks: ["root-minus", "root-plus"] },
      ],
    }),
    topic({
      id: "u-cs-big-o",
      level: L,
      subject: "cs",
      title: "Big O: comparing growth rates",
      aliases: ["big o", "complexity", "time complexity", "algorithm analysis", "growth rates"],
      objectives: ["Hear log n, n, n log n and n squared side by side.", "Hear which grows fastest as n gets large."],
      study: [
        "Big O describes how the work of an algorithm grows with the input size n.",
        "Four curves play here: log n, a binary search; n, a linear scan; n log n, merge sort; and n squared, comparing every pair.",
        "At n equals 8 they are 3, 8, 24 and 64. As n grows, n squared pulls far ahead.",
      ],
      doc: graph({
        id: "u-cs-big-o",
        title: "log n, n, n log n and n^2",
        subject: "cs.algorithms",
        x: { min: 1, max: 10, label: "n" },
        y: { min: 0, max: 100, label: "steps" },
        grid: 1,
        derive: false,
        curves: [
          { id: "logn", expr: "log2(x)", label: "log n" },
          { id: "n", expr: "x", label: "n" },
          { id: "nlogn", expr: "x*log2(x)", label: "n log n" },
          { id: "n2", expr: "x^2", label: "n squared" },
        ],
        landmarks: [
          mark("logn8", "custom", [8, 3], "log n at 8: 3 steps.", ["logn"]),
          mark("n8", "custom", [8, 8], "n at 8: 8 steps.", ["n"]),
          mark("nlogn8", "custom", [8, 24], "n log n at 8: 24 steps.", ["nlogn"]),
          mark("n28", "custom", [8, 64], "n squared at 8: 64 steps.", ["n2"]),
        ],
        summary: "Four growth rates. At n equals 8: log n is 3, n is 8, n log n is 24 and n squared is 64.",
      }),
      practice: [
        { kind: "find", prompt: "Find n squared at n equals 8.", landmark: "n28" },
        { kind: "mark", prompt: "Mark log n and n log n at n equals 8.", landmarks: ["logn8", "nlogn8"] },
      ],
    }),
  ];
}
