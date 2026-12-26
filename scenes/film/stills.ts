import { brailleDots } from "@unseen/braille";
import { DEFAULT_HEIGHTS } from "@unseen/relief";
import { MM_PER_UNIT, plateLayout } from "../relief/plate";
import { drawnStrokes } from "../relief/sample";
import { filmAnchors } from "./anchors";
import { CLASS_FUNCTIONS, GRAPHS, SEATS, lowestX } from "./classroom";
import {
  CHAPTERS,
  FIELD_IDS,
  FILM_X,
  FILM_Y,
  GRID,
  LIFT,
  cameraAt,
  curveY,
  fieldPing,
  filmDoc,
  onCard,
  type Vec3,
} from "./director";
import { fieldDoc, hills, learnPage, onLearnPage } from "./field";
import { HAND, HAND_SIZE, onHand, type Limb } from "./hand";
import { lens } from "./opening";

/**
 * The film's chapters as still figures, for a visitor who wants no motion or a device that cannot draw 3D
 * (PLAN 5b). They are the film's own pictures: its camera at the place where the chapter rests, its page,
 * its hand and its class. So they can never say something the film does not. Worked out once, on the
 * server; the browser gets lines.
 */
export type Place = [number, number];

/** How wide a figure is, in its own units. */
const WIDTH = 480;
const PAD = 6;
const round = (v: number) => Math.round(v * 10) / 10;
const path = (at: readonly Place[], closed = false) =>
  at.map(([x, y], i) => `${i ? "L" : "M"}${round(x)} ${round(y)}`).join("") +
  (closed ? "Z" : "");

/** Leaves out places so close to the one before that nobody could see the difference: every visitor downloads them. */
const thinned = (at: readonly Place[]) =>
  at.reduce<Place[]>((kept, q, i) => {
    const last = kept.at(-1);
    const near = last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 2.5;
    return near && i < at.length - 1 ? kept : [...kept, q];
  }, []);

/** Looks at the world as the film does at progress p, and fits what must be whole (`all`) into the figure. */
function picture(p: number, all: readonly Vec3[]) {
  const { pos, target } = cameraAt(p, a);
  const see = lens(pos, target);
  const seen = all.map(see);
  const [xs, ys] = [seen.map((q) => q.x), seen.map((q) => q.y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const scale = (WIDTH - 2 * PAD) / (Math.max(...xs) - left);
  const place = (q: Vec3): Place => {
    const { x, y } = see(q);
    return [(x - left) * scale + PAD, (y - top) * scale + PAD];
  };
  const height = (Math.max(...ys) - top) * scale + 2 * PAD;
  /** How large one unit of the world is there. */
  const size = ([x, y, z]: Vec3) => {
    const [u, v] = [place([x - 0.5, y, z]), place([x + 0.5, y, z])];
    return Math.hypot(u[0] - v[0], u[1] - v[1]);
  };
  return { place, size, box: [WIDTH, Math.ceil(height)] as Place };
}

const a = filmAnchors();
const rest = (id: (typeof CHAPTERS)[number]["id"]) =>
  CHAPTERS.find((c) => c.id === id)!.jump;
const span = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);

/** Make at rest: the printed page with its Braille, the raised line and the hand that reads it. */
export function plateStill() {
  const page = plateLayout(filmDoc()).graphic;
  const [w, d] = [page.widthMm, page.heightMm].map(
    (v) => v / 2 / MM_PER_UNIT,
  ) as Place;
  const y = a.paperY;
  const onPage = ([mx, my]: readonly number[], high = 0): Vec3 => [
    mx! / MM_PER_UNIT - w,
    y + high,
    my! / MM_PER_UNIT - d,
  ];
  const [front, corners]: Vec3[][] = [
    [
      [-w, y, d],
      [w, y, d],
      [w, 0, d],
      [-w, 0, d],
    ],
    [
      [-w, y, -d],
      [w, y, -d],
      [w, y, d],
      [-w, y, d],
    ],
  ] as Vec3[][];
  const { place, size, box } = picture(rest("make"), [...front!, ...corners!]);
  const vertex = a.onPlate([0, curveY(0)]);
  const point: Vec3 = [vertex[0], y + a.ridge, vertex[1]];
  const unit = size(point);
  const line = (high: number) =>
    path(
      span(48).map((t) => {
        const x = FILM_X[0] + (FILM_X[1] - FILM_X[0]) * t;
        const [wx, wz] = a.onPlate([x, curveY(x)]);
        return place([wx, y + high, wz]);
      }),
    );
  const strokes = page.items.flatMap((i) =>
    i.kind === "line" && (i.role === "axis" || i.role === "tick")
      ? [path(i.points.map((q) => place(onPage(q))))]
      : [],
  );
  const dots = page.items.flatMap((i) =>
    i.kind === "braille" ? brailleDots(i.text, i.at) : [],
  );
  const keys = page.items.flatMap((i) => (i.kind === "dot" ? [i.at] : []));
  const mark = page.items.find((i) => i.kind === "area");
  const spot = (q: readonly number[], high: number) => {
    const [px, py] = place(onPage(q, high));
    return `M${round(px)} ${round(py)}h0`;
  };
  const limbs: Limb[] = [
    ...HAND.index,
    HAND.middle,
    HAND.ring,
    HAND.little,
    ...HAND.thumb,
    HAND.palm,
    HAND.arm,
  ];
  const [x0, , z0] = point;
  return {
    box,
    sheet: path(corners!.map(place), true),
    edge: path(front!.map(place), true),
    axes: strokes.join(""),
    labels: dots.map((q) => spot(q, 0)).join(""),
    label: round(0.15 * unit),
    mark:
      mark?.kind === "area"
        ? path(
            mark.points.map((q) => place(onPage(q))),
            true,
          )
        : "",
    keys: keys.map((q) => spot(q, a.ridge)).join(""),
    key: round((DEFAULT_HEIGHTS.landmark / MM_PER_UNIT) * 2.4 * unit),
    curve: line(a.ridge),
    foot: line(0),
    stroke: round(0.17 * unit),
    point: place(point).map(round) as Place,
    /** The hand's shadow, limb by limb, each as thick as it is there. */
    hand: limbs.map(([from, to, thin, thick]) => ({
      d: path(
        [from, to].map((q) => {
          const [right, near] = onHand(q);
          return place([x0 + right, y, z0 + near]);
        }),
      ),
      width: round((thin + thick) * HAND_SIZE * unit),
    })),
  };
}

/** Teach at rest: nine sheets with a graph on each and every student's point at its lowest place. */
export function classStill() {
  const [w, d] = [GRID.cardW / 2, GRID.cardH / 2];
  const corners = SEATS.map(([x, z]): Vec3[] => [
    [x - w, a.paperY, z - d],
    [x + w, a.paperY, z - d],
    [x + w, a.paperY, z + d],
    [x - w, a.paperY, z + d],
  ]);
  const { place, box } = picture(rest("teach"), corners.flat());
  const sheets = SEATS.map((seat, i) => {
    const { f } = CLASS_FUNCTIONS[GRAPHS[i]!]!;
    const at = (x: number) =>
      place(onCard([...seat], x, f(x) + LIFT, a.paperY));
    const xs = span(40)
      .map((t) => FILM_X[0] + (FILM_X[1] - FILM_X[0]) * t)
      .filter((x) => f(x) + LIFT <= FILM_Y[1]);
    return {
      sheet: path(corners[i]!.map(place), true),
      curve: path(xs.map(at)),
      point: at(lowestX(f)).map(round) as Place,
    };
  });
  return { box, sheets };
}

/**
 * Learn: its five diagrams in two rows, each as the film's camera sees it when it answers, standing on the
 * point's way. The point has passed them all: it waits at the end of the second row.
 */
export function diagramsStill() {
  const [columns, gap, tall, step] = [3, 24, 100, 152];
  const cell = (WIDTH - gap * (columns + 1)) / columns;
  /** The middle and the ground of a place in the rows. */
  const stand = (k: number): Place => [
    gap + (k % columns) * (cell + gap) + cell / 2,
    PAD + tall + Math.floor(k / columns) * step,
  ];
  const diagrams = FIELD_IDS.map((id, k) => {
    const doc = fieldDoc(id);
    const lines: { at: Vec3[]; closed: boolean }[] = [];
    if (doc) {
      const page = learnPage(doc);
      const place = onLearnPage(k, page, a.paperY);
      for (const { pts, closed } of drawnStrokes(page.items))
        lines.push({ at: pts.map(place), closed });
    } else {
      const land = hills(k, a.paperY);
      const rows = span(6);
      if (land)
        for (const row of rows)
          for (const along of [true, false])
            lines.push({
              at: span(16).map((t) => {
                const [u, v] = along ? [t, row] : [row, t];
                const high = land.height(
                  Math.round(u * land.last),
                  Math.round(v * land.last),
                );
                return land.place(u, v, high);
              }),
              closed: false,
            });
    }
    const { pos, target } = cameraAt(fieldPing(k, a) + 0.012, a);
    const see = lens(pos, target);
    const seen = lines.map(({ at, closed }) => ({
      at: at.map(see).map(({ x, y }): Place => [x, y]),
      closed,
    }));
    const [xs, ys] = [0, 1].map((n) =>
      seen.flatMap(({ at }) => at.map((q) => q[n]!)),
    ) as [number[], number[]];
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
    const scale = Math.min(cell / (right - left), tall / (bottom - top));
    const [x, ground] = stand(k);
    const place = ([px, py]: Place): Place => [
      x + (px - (left + right) / 2) * scale,
      ground - (bottom - py) * scale,
    ];
    return seen
      .map(({ at, closed }) => path(thinned(at.map(place)), closed))
      .join("");
  });
  const [end, ground] = stand(FIELD_IDS.length);
  const ways = [stand(0)[1], ground].map((y) => y + 16);
  return {
    box: [WIDTH, ways[1]! + 20] as Place,
    diagrams,
    ways: `M${gap} ${ways[0]}H${WIDTH - gap}M${gap} ${ways[1]}H${round(end)}`,
    point: [round(end), ways[1]!] as Place,
  };
}
