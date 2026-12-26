import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  Fog,
  HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  Points,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  InstancedMesh,
  Matrix4,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { buildPlate } from "../relief/plate";
import { noWords, pigment, plateMaterial } from "../relief/plateMaterial";
import type { TierSettings } from "../stage/tier";
import { anchorsOn } from "./anchors";
import {
  FILM_X,
  FILM_Y,
  FOV,
  GRID,
  LINE_SPREAD,
  TEACH_BORN,
  TEACH_SPEED,
  TRAVEL,
  W,
  band,
  classShowAt,
  curveY,
  ease,
  fieldPing,
  keyElevation,
  travelPath,
  filmDoc,
  drawnAt,
  span,
  type Anchors,
  type FilmState,
  type Vec3,
  waveSize,
  type Wave,
} from "./director";
import {
  FIND_AT,
  GRAPHS,
  SEATS,
  TEACHER_SEAT,
  CLASS_FUNCTIONS,
  lowestX,
  startX,
} from "./classroom";
import { HOMING, arrivalAt, arrivals, codaAt, homeClock } from "./coda";
import { evenly, gauss, grainOffset, rng } from "./grains";
import { WORDS_GAP } from "../stage/framing";
import { buildField } from "./field";
import {
  MAX_WAVES,
  SHEET_EDGE,
  axesFragment,
  axesVertex,
  cardFragment,
  cardLineVertex,
  cardVertex,
  studentFragment,
  studentVertex,
  handFragment,
  handVertex,
  particleFragment,
  particleVertex,
  pointFragment,
  pointVertex,
  ringFragment,
  ringVertex,
  sheetShadeFragment,
  sheetShadeVertex,
} from "./shaders";

/**
 * Night on the canvas: the colour that comes out of the film's neutral tone mapping as the page's own
 * night (--night, #07080C), so the canvas meets the header, the rail and the words without a seam.
 * The tone mapping darkens the darkest values, so night goes in a little lighter (its inverse).
 */
const DARK = pigment("#07080C", { light: 1, toned: true });
/** The locator's size: disc radius in CSS pixels is POINT_SCALE over the distance to the camera (4 to 12). */
const POINT_SCALE = 34;
const PAPER = new Color("#FCF8EF");
/** The desk is a shade below the paper, so the printed plate reads as its own sheet. */
const DESK = new Color("#EFE9DD");
/**
 * What a flat sheet gets when the light is on: from the key light, whatever its height, and from the sky
 * around it, about 1 to 0.75. Together they are more than the sheet's own white, because the tone mapping
 * holds bright paper back.
 */
const KEY_ON_SHEET = 3.05;
const FILL_ON_SHEET = 2.3;
const ON_SHEET = (KEY_ON_SHEET + FILL_ON_SHEET) / Math.PI;

/** How much paper one repeat of the fibre texture covers, in world units. */
const FIBRE_TILE = 1.6;

/**
 * The paper: long fibres lying every way across the sheet, as in uncoated stock. The desk's surface
 * uses it as relief under the key light, and the waves and the lamp show it where they pass.
 */
function paperFibres(size = 512, fibres = 9000): DataTexture {
  const r = rng(7);
  const sheet = new Float32Array(size * size);
  for (let k = 0; k < fibres; k++) {
    let x = r() * size;
    let y = r() * size;
    let angle = r() * Math.PI * 2;
    const bend = (r() - 0.5) * 0.12;
    const tone = r() < 0.5 ? -1 : 1;
    const length = 10 + r() * 34;
    for (let i = 0; i < length; i++) {
      const at = (Math.floor(y) % size) * size + (Math.floor(x) % size);
      sheet[at] = sheet[at]! + tone;
      x = (x + Math.cos(angle) + size) % size;
      y = (y + Math.sin(angle) + size) % size;
      angle += bend;
    }
  }
  const data = new Uint8Array(size * size);
  for (let i = 0; i < data.length; i++)
    data[i] = Math.max(
      0,
      Math.min(255, 128 + sheet[i]! * 34 + (r() - 0.5) * 30),
    );
  const tex = new DataTexture(data, size, size, RedFormat);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Two axes with a tick at every whole number, as strips lying on the paper. */
function axesStrips(a: Anchors): BufferGeometry {
  const TICK = 0.13;
  const at: number[] = [];
  const across: number[] = [];
  const strip = (from: [number, number], to: [number, number]) => {
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    const long = Math.hypot(dx, dz);
    const side = [-dz / long, dx / long] as const;
    for (const [end, s] of [
      [from, -1],
      [from, 1],
      [to, 1],
      [from, -1],
      [to, 1],
      [to, -1],
    ] as const) {
      at.push(end[0], 0, end[1]);
      across.push(side[0] * s, side[1] * s);
    }
  };
  strip(a.onPlate([FILM_X[0] - 0.4, 0]), a.onPlate([FILM_X[1] + 0.4, 0]));
  strip(a.onPlate([0, FILM_Y[0]]), a.onPlate([0, FILM_Y[1]]));
  const ticks = (range: readonly [number, number]) =>
    Array.from(
      { length: range[1] - range[0] + 1 },
      (_, i) => range[0] + i,
    ).filter((v) => v !== 0);
  for (const x of ticks(FILM_X)) {
    const [wx, wz] = a.onPlate([x, 0]);
    strip([wx, wz - TICK], [wx, wz + TICK]);
  }
  for (const y of ticks(FILM_Y)) {
    const [wx, wz] = a.onPlate([0, y]);
    strip([wx - TICK, wz], [wx + TICK, wz]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(Float32Array.from(at), 3),
  );
  geometry.setAttribute(
    "aAcross",
    new BufferAttribute(Float32Array.from(across), 2),
  );
  return geometry;
}

export interface FilmExtras {
  pixelRatio: number;
  /** The film camera, already placed for this frame, and the canvas size in CSS pixels. */
  camera: PerspectiveCamera;
  view: { w: number; h: number };
  /** The part of the screen the picture lives in, in CSS pixels: [left, top, right, bottom]. */
  clear: [number, number, number, number] | null;
  /** Where the words on the printed page stand, one box for each piece, in the same pixels. */
  printWords: readonly [number, number, number, number][];
  /** Extra wavefronts (idle pulse, the playing demo). */
  waves: Wave[];
  /** World x, z of the real pointer on the paper, or null. */
  cursor: [number, number] | null;
  /** Where the point is on its line (diagram x), until it leaves the line. */
  pointX: number;
  /** The Play demo: how far to the right the line has been heard, and how fully that shows (0 to 1). */
  play: { heard: number; lit: number } | null;
  /** 0 the dark world, 1 light mode (the same film as ink on paper). */
  ink: number;
  /** How far the scroll has come through the coda, the stretch after the film (see coda.ts). */
  coda: number;
}

export class FilmWorld {
  readonly scene = new Scene();
  /** Drawn after tone mapping: the orange point. */
  readonly overlay = new Scene();
  readonly anchors: Anchors;
  private readonly particleMat: ShaderMaterial;
  private readonly ringMat: ShaderMaterial;
  private readonly pointMat: ShaderMaterial;
  private readonly cardMat: ShaderMaterial;
  private readonly cardLineMat: ShaderMaterial;
  private readonly studentMat: ShaderMaterial;
  private readonly key: DirectionalLight;
  private readonly fill: HemisphereLight;
  private readonly desk: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private readonly axes: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly hand: Mesh<PlaneGeometry, ShaderMaterial>;
  /** The printed sheet's shadow on the desk. */
  private readonly sheetShade: Mesh<PlaneGeometry, ShaderMaterial>;
  /** When each student's point has come home to the teacher's, in progress. */
  private readonly homecomings: number[];
  /** Everything the film draws only for part of its length. */
  private readonly parts: Record<
    | "rings"
    | "plate"
    | "line"
    | "field"
    | "trail"
    | "sheets"
    | "graphs"
    | "class",
    Object3D
  >;
  private readonly waveData = Array.from(
    { length: MAX_WAVES },
    () => new Vector4(),
  );
  private readonly bandData = new Float32Array(MAX_WAVES).fill(1);
  /** The point's own light on the paper, and the picture's side of the screen: shared by the shaders. */
  private readonly lamp = new Vector4(0, 0, 0, 0.2);
  private readonly picture = new Vector4();
  /** The canvas in device pixels. */
  private readonly view = { value: new Vector2(1, 1) };
  private readonly shared = {
    uLamp: { value: this.lamp },
    uPicture: { value: this.picture },
    uGap: { value: 1 },
    uFeather: { value: 1 },
  };
  private readonly plateUniforms = {
    uLift: { value: 0.03 },
    uSolid: { value: 0 },
    uFrom: { value: new Vector2() },
    uPicture: this.shared.uPicture,
    uWords: { value: noWords() },
    uGap: this.shared.uGap,
    uFeather: this.shared.uFeather,
  };
  private readonly disposables: { dispose(): void }[] = [];

  constructor(settings: TierSettings) {
    const doc = filmDoc();
    const plate = buildPlate(doc);
    this.anchors = anchorsOn(plate.layout, doc);
    const { paperY, ridge } = this.anchors;

    this.scene.background = DARK.clone();
    this.scene.fog = new Fog(DARK.clone());

    const waveUniforms = {
      uWaves: { value: this.waveData },
      uBands: { value: this.bandData },
      uWaveCount: { value: 0 },
    };

    // Desk: paper that is black until the light comes on.
    const fibres = paperFibres();
    const deskBump = fibres.clone();
    deskBump.repeat.set(260 / FIBRE_TILE, 260 / FIBRE_TILE);
    // The desk runs from behind the plate to beyond the class grid, the whole length of the film.
    this.desk = new Mesh(
      new PlaneGeometry(260, 260),
      new MeshStandardMaterial({
        color: DESK,
        roughness: 0.94,
        bumpMap: deskBump,
        bumpScale: 0.35,
      }),
    );
    this.desk.rotation.x = -Math.PI / 2;
    this.desk.position.z = 40;
    this.scene.add(this.desk);

    // Each note's wave, and the lamp's pool of light, on the paper.
    this.ringMat = new ShaderMaterial({
      vertexShader: ringVertex,
      fragmentShader: ringFragment,
      uniforms: {
        ...waveUniforms,
        ...this.shared,
        uFibre: { value: fibres },
        uLight: { value: 0 },
        uInk: { value: 0 },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
    });
    const rings = new Mesh(new PlaneGeometry(260, 260), this.ringMat);
    rings.rotation.x = -Math.PI / 2;
    rings.position.z = 40;
    rings.position.y = paperY + 0.002;
    this.scene.add(rings);

    // The empty graph everybody knows: two thin axes with their ticks.
    this.axes = new Mesh(
      axesStrips(this.anchors),
      new ShaderMaterial({
        vertexShader: axesVertex,
        fragmentShader: axesFragment,
        uniforms: {
          ...this.shared,
          uHalf: { value: 0.016 },
          uShow: { value: 0 },
          uInk: { value: 0 },
        },
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    this.axes.position.y = paperY + 0.004;
    this.axes.frustumCulled = false;
    this.scene.add(this.axes);

    // The reader's hand: its shadow, on a sheet just above the ridge so it falls over the ridge too.
    this.hand = new Mesh(
      new PlaneGeometry(60, 60),
      new ShaderMaterial({
        vertexShader: handVertex,
        fragmentShader: handFragment,
        uniforms: { ...this.shared, uShow: { value: 0 } },
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    this.hand.rotation.x = -Math.PI / 2;
    this.hand.renderOrder = 2;
    this.scene.add(this.hand);

    // The printed plate: the real STL, lifted and made solid by shader.
    const plateMat = plateMaterial(plate, this.plateUniforms, paperY, {
      light: ON_SHEET,
      toned: true,
    });
    const plateMesh = new Mesh(plate.geometry, plateMat);
    this.scene.add(plateMesh);
    const [wide, , deep] = plate.size;
    this.sheetShade = new Mesh(
      new PlaneGeometry(wide + 3, deep + 3),
      new ShaderMaterial({
        vertexShader: sheetShadeVertex,
        fragmentShader: sheetShadeFragment,
        uniforms: {
          ...this.shared,
          uHalf: { value: new Vector2(wide / 2, deep / 2) },
          uAway: { value: new Vector2() },
          uShow: { value: 0 },
        },
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    this.sheetShade.rotation.x = -Math.PI / 2;
    this.sheetShade.position.y = 0.004;
    plateMesh.add(this.sheetShade);

    // Lights from the upper left (north-west), off in the dark world. They are white: the paper itself
    // is warm, and warm light on it would turn it yellow, away from the page's own paper.
    this.key = new DirectionalLight(new Color("#FFFFFF"), 0);
    const [kx, kz] = this.anchors.onPlate([0, 0.5]);
    this.key.target.position.set(kx, paperY, kz);
    this.scene.add(this.key.target);
    this.fill = new HemisphereLight(
      new Color("#FFFFFF"),
      new Color("#D9D6CF"),
      0,
    );
    this.scene.add(this.key, this.fill);

    // Grains: the curve (already on the line, unlit until sound reaches it) and a dust field. The
    // line is drawn at an even pace along itself, so its steep arms are as dense as its turn. Most
    // grains sit exactly on it; a few have fallen just below, toward the page's lower edge (+z), so
    // the line has a crisp upper edge and a soft lower one (Motion Guide, the signature).
    const nCurve = settings.curveParticles;
    const nDust = settings.dustParticles;
    const n = nCurve + nDust;
    const pos = new Float32Array(n * 3);
    const off = new Float32Array(n * 3);
    const kind = new Float32Array(n);
    const reveal = new Float32Array(n);
    const seed = new Float32Array(n);
    const r = rng(42);
    const along = evenly((t) =>
      this.anchors.onPlate([FILM_X[0] + 6 * t, curveY(FILM_X[0] + 6 * t)]),
    );
    for (let i = 0; i < nCurve; i++) {
      const x = FILM_X[0] + 6 * along((i + r()) / nCurve);
      const [wx, wz] = this.anchors.onPlate([x, curveY(x)]);
      pos.set([wx, paperY, wz], i * 3);
      off.set(grainOffset(r), i * 3);
      reveal[i] = drawnAt(x) - 0.002;
      seed[i] = r();
    }
    for (let i = nCurve; i < n; i++) {
      // Dust lies around the graph, the only place where a sound passes over it.
      const z = (r() - 0.5) * 26;
      pos.set([(r() - 0.5) * 34, paperY + 0.02 + r() ** 3 * 2.6, z], i * 3);
      off.set([(r() - 0.5) * 0.5, (r() - 0.5) * 0.2, (r() - 0.5) * 0.5], i * 3);
      kind[i] = 1;
      seed[i] = r();
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(pos, 3));
    geo.setAttribute("aOffset", new BufferAttribute(off, 3));
    geo.setAttribute("aKind", new BufferAttribute(kind, 1));
    geo.setAttribute("aReveal", new BufferAttribute(reveal, 1));
    geo.setAttribute("aSeed", new BufferAttribute(seed, 1));
    this.particleMat = new ShaderMaterial({
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      uniforms: {
        ...waveUniforms,
        ...this.shared,
        uProgress: { value: 0 },
        uSpread: { value: 0.16 },
        uLift: { value: 0.03 },
        uSolid: { value: 0 },
        uLight: { value: 0 },
        uPixelRatio: { value: 1 },
        uView: this.view,
        uPxPerUnit: { value: 1 },
        uFocus: { value: 1 },
        uLens: { value: 1 },
        uPaperY: { value: paperY },
        uRidge: { value: ridge },
        uInk: { value: 0 },
        uFieldShow: { value: 0 },
        uTrailShow: { value: 0 },
        uPlayReach: { value: 0 },
        uPlayMix: { value: 0 },
        uCursor: { value: new Vector4(0, 0, 0, 0.45) },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
    });
    const particles = new Points(geo, this.particleMat);
    particles.frustumCulled = false;
    this.scene.add(particles);

    // Learn: the five real diagrams of the field, drawn by the same particles.
    const field = buildField(settings.fieldPerDiagram, paperY, rng(7));
    const nf = field.index.length;
    const fieldGeo = new BufferGeometry();
    fieldGeo.setAttribute("position", new BufferAttribute(field.positions, 3));
    // A hair of scatter, so the pages' lines read as drawn pigment instead of a row of dots.
    fieldGeo.setAttribute(
      "aOffset",
      new BufferAttribute(
        Float32Array.from({ length: nf * 3 }, () => gauss(r) * 0.012),
        3,
      ),
    );
    fieldGeo.setAttribute(
      "aKind",
      new BufferAttribute(new Float32Array(nf).fill(2), 1),
    );
    fieldGeo.setAttribute(
      "aReveal",
      new BufferAttribute(
        Float32Array.from(
          field.index,
          (k) => fieldPing(k, this.anchors) - 0.002,
        ),
        1,
      ),
    );
    fieldGeo.setAttribute(
      "aLandmark",
      new BufferAttribute(new Float32Array(nf), 1),
    );
    fieldGeo.setAttribute(
      "aSeed",
      new BufferAttribute(
        Float32Array.from({ length: nf }, () => r()),
        1,
      ),
    );
    const fieldPoints = new Points(fieldGeo, this.particleMat);
    fieldPoints.frustumCulled = false;
    this.scene.add(fieldPoints);

    // The trail: the ink line the point draws from the plate's vertex to the class, revealed as it
    // passes. Its grains lie on the path itself, a hair apart across it, so it reads as one line.
    const nTrail = Math.round(settings.fieldPerDiagram * 1.4);
    const trailPos = new Float32Array(nTrail * 3);
    const trailReveal = new Float32Array(nTrail);
    const travelled = (t: number) => TRAVEL[0] + (TRAVEL[1] - TRAVEL[0]) * t;
    const onTrail = evenly((t) => {
      const [x, , z] = travelPath(travelled(t), this.anchors);
      return [x, z];
    });
    for (let i = 0; i < nTrail; i++) {
      const at = travelled(onTrail((i + r()) / nTrail));
      const [tx, ty, tz] = travelPath(at, this.anchors);
      trailPos.set([tx + gauss(r) * 0.01, ty - 0.02, tz], i * 3);
      trailReveal[i] = at;
    }
    const trailGeo = new BufferGeometry();
    trailGeo.setAttribute("position", new BufferAttribute(trailPos, 3));
    trailGeo.setAttribute(
      "aOffset",
      new BufferAttribute(new Float32Array(nTrail * 3), 3),
    );
    trailGeo.setAttribute(
      "aKind",
      new BufferAttribute(new Float32Array(nTrail).fill(3), 1),
    );
    trailGeo.setAttribute("aReveal", new BufferAttribute(trailReveal, 1));
    trailGeo.setAttribute(
      "aLandmark",
      new BufferAttribute(new Float32Array(nTrail), 1),
    );
    trailGeo.setAttribute(
      "aSeed",
      new BufferAttribute(
        Float32Array.from({ length: nTrail }, () => r()),
        1,
      ),
    );
    const trailPoints = new Points(trailGeo, this.particleMat);
    trailPoints.frustumCulled = false;
    this.scene.add(trailPoints);

    // Teach: the class, one plate per student, lit as the teacher's wave reaches it.
    const teach = {
      uProgress: { value: 0 },
      uTeachBorn: { value: TEACH_BORN },
      uTeachSpeed: { value: TEACH_SPEED },
      uGridCenter: { value: [0, GRID.z] },
    };
    const cardGeo = new PlaneGeometry(
      GRID.cardW + 2 * SHEET_EDGE,
      GRID.cardH + 2 * SHEET_EDGE,
    ).rotateX(-Math.PI / 2);
    this.cardMat = new ShaderMaterial({
      vertexShader: cardVertex,
      fragmentShader: cardFragment,
      uniforms: {
        ...teach,
        ...this.shared,
        uInk: { value: 0 },
        uShow: { value: 0 },
        uCard: { value: [GRID.cardW, GRID.cardH] },
        uPaper: { value: PAPER.clone() },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
    });
    const cards = new InstancedMesh(cardGeo, this.cardMat, SEATS.length);
    SEATS.forEach(([cx, cz], i) =>
      cards.setMatrixAt(
        i,
        new Matrix4().makeTranslation(cx, paperY + 0.01, cz),
      ),
    );
    cards.frustumCulled = false;
    this.scene.add(cards);

    // Each plate shows its own graph; the teacher's plate (the centre) keeps the parabola.
    const perCard = 240;
    const lineCenter = new Float32Array(SEATS.length * perCard * 2);
    const lineFn = new Float32Array(SEATS.length * perCard);
    const lineX = new Float32Array(SEATS.length * perCard);
    SEATS.forEach(([cx, cz], i) => {
      for (let j = 0; j < perCard; j++) {
        const k = i * perCard + j;
        lineCenter.set([cx, cz], k * 2);
        lineFn[k] = GRAPHS[i]!;
        lineX[k] = FILM_X[0] + ((FILM_X[1] - FILM_X[0]) * j) / (perCard - 1);
      }
    });
    const lineGeo = new BufferGeometry();
    lineGeo.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(lineX.length * 3), 3),
    );
    lineGeo.setAttribute("aCenter", new BufferAttribute(lineCenter, 2));
    lineGeo.setAttribute("aFn", new BufferAttribute(lineFn, 1));
    lineGeo.setAttribute("aX", new BufferAttribute(lineX, 1));
    const card = {
      uCard: { value: [GRID.cardW, GRID.cardH] },
      uPaperY: { value: paperY },
    };
    this.cardLineMat = new ShaderMaterial({
      vertexShader: cardLineVertex,
      fragmentShader: particleFragment,
      uniforms: {
        ...teach,
        ...card,
        ...this.shared,
        uView: this.view,
        uInk: { value: 0 },
        uShow: { value: 0 },
        uPixelRatio: { value: 1 },
        uPxPerUnit: { value: 1 },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
    });
    const lines = new Points(lineGeo, this.cardLineMat);
    lines.frustumCulled = false;
    this.scene.add(lines);

    // Each student's own point: every plate but the teacher's. It starts away from its graph's lowest
    // point and finds it; drawn after tone mapping like the teacher's point.
    const students = SEATS.map((c, i) => ({ c, fn: GRAPHS[i]! })).filter(
      (_, i) => i !== TEACHER_SEAT,
    );
    const targets = students.map((st) => lowestX(CLASS_FUNCTIONS[st.fn]!.f));
    this.homecomings = students.map(({ c: [x, z] }) =>
      arrivalAt(Math.hypot(x, z - GRID.z)),
    );
    const studentGeo = new BufferGeometry();
    studentGeo.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(students.length * 3), 3),
    );
    studentGeo.setAttribute(
      "aCenter",
      new BufferAttribute(Float32Array.from(students.flatMap((st) => st.c)), 2),
    );
    studentGeo.setAttribute(
      "aFn",
      new BufferAttribute(
        Float32Array.from(students, (st) => st.fn),
        1,
      ),
    );
    studentGeo.setAttribute(
      "aTargetX",
      new BufferAttribute(Float32Array.from(targets), 1),
    );
    studentGeo.setAttribute(
      "aStartX",
      new BufferAttribute(
        Float32Array.from(students, (st) =>
          startX(CLASS_FUNCTIONS[st.fn]!.f, 1.4 + r() * 1.4),
        ),
        1,
      ),
    );
    studentGeo.setAttribute(
      "aFindAt",
      new BufferAttribute(Float32Array.from(FIND_AT), 1),
    );
    this.studentMat = new ShaderMaterial({
      vertexShader: studentVertex,
      fragmentShader: studentFragment,
      uniforms: {
        ...teach,
        ...card,
        ...this.shared,
        uView: this.view,
        uPixelRatio: { value: 1 },
        uPxPerUnit: { value: 1 },
        uScale: { value: POINT_SCALE },
        uInk: { value: 0 },
        uClassShow: { value: 0 },
        uMain: { value: [0, 0, 0] },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    });
    const studentPoints = new Points(studentGeo, this.studentMat);
    studentPoints.frustumCulled = false;
    this.overlay.add(studentPoints);

    // The orange point, in its own pass after tone mapping.
    const pointGeo = new BufferGeometry();
    pointGeo.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(3), 3),
    );
    this.pointMat = new ShaderMaterial({
      vertexShader: pointVertex,
      fragmentShader: pointFragment,
      uniforms: {
        uPos: { value: [0, 0, 0] },
        uScale: { value: POINT_SCALE },
        uGrow: { value: 1 },
        uPixelRatio: { value: 1 },
        uGround: { value: 0 },
        uShow: { value: 1 },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    });
    const point = new Points(pointGeo, this.pointMat);
    point.frustumCulled = false;
    this.overlay.add(point);

    this.parts = {
      rings,
      plate: plateMesh,
      line: particles,
      field: fieldPoints,
      trail: trailPoints,
      sheets: cards,
      graphs: lines,
      class: studentPoints,
    };

    this.disposables.push(
      fibres,
      deskBump,
      geo,
      fieldGeo,
      trailGeo,
      cardGeo,
      lineGeo,
      studentGeo,
      pointGeo,
      plate.geometry,
      plateMat,
      this.particleMat,
      this.ringMat,
      this.pointMat,
      this.cardMat,
      this.cardLineMat,
      this.studentMat,
      this.desk.geometry,
      this.desk.material,
      this.axes.geometry,
      this.axes.material,
      this.hand.geometry,
      this.hand.material,
      this.sheetShade.geometry,
      this.sheetShade.material,
      rings.geometry,
    );
  }

  update(state: FilmState, extras: FilmExtras, filmWaves: Wave[]): void {
    const light = Math.max(state.light, extras.ink);
    const p = state.progress;
    const { paperY, ridge } = this.anchors;
    this.desk.material.emissive.copy(DARK).multiplyScalar(1 - light);
    // From the upper left (azimuth 315, north is -z), at the chapter's elevation.
    const elev = (keyElevation(p) * Math.PI) / 180;
    const t = this.key.target.position;
    this.key.position.set(
      t.x - Math.cos(elev) * 14 * Math.SQRT1_2,
      t.y + Math.sin(elev) * 14,
      t.z - Math.cos(elev) * 14 * Math.SQRT1_2,
    );
    // The sheet stays as bright while the light sinks over it (Motion Guide, "Light direction").
    this.key.intensity = (KEY_ON_SHEET * light) / Math.sin(elev);
    this.fill.intensity = FILL_ON_SHEET * light;
    // The room behind the desk, and the fog the desk ends in, are the desk as these lights leave it: a
    // matt sheet facing up. So it has no far edge, in any chapter.
    const room = this.scene.background as Color;
    room
      .copy(DESK)
      .multiplyScalar(ON_SHEET * light)
      .add(this.desk.material.emissive);
    (this.scene.fog as Fog).color.copy(room);
    this.plateUniforms.uLift.value = state.lift;
    this.plateUniforms.uSolid.value = state.solid;
    // The sheet is as thick as its base; its shadow goes with the light, or with the sheet in light mode.
    const shade = this.sheetShade.material.uniforms;
    const away = (paperY * Math.SQRT1_2) / Math.tan(elev);
    (shade.uAway!.value as Vector2).set(away, away);
    shade.uShow!.value = state.solid * light * (1 - ease(span(p, W.release)));

    // The point: on its line where the scroll or the demo's sound has it, then where the director puts it.
    const pt = this.pointMat.uniforms;
    let at: Vec3 = state.point;
    if (p < TRAVEL[0]) {
      const [px, pz] = this.anchors.onPlate([
        extras.pointX,
        curveY(extras.pointX),
      ]);
      at = [px, at[1], pz];
    }
    const show = state.pointShow;
    const ground = Math.max(state.ground, extras.ink);
    pt.uPos!.value = at;
    pt.uShow!.value = show;
    pt.uGround!.value = ground;
    pt.uPixelRatio!.value = extras.pixelRatio;
    this.plateUniforms.uFrom.value.set(at[0], at[2]);
    // The lens is always focused on the point; the picture keeps to its side of the screen.
    const { w, h } = extras.view;
    const ratio = extras.pixelRatio;
    const focus = Math.max(
      0.2,
      -new Vector3(...at).applyMatrix4(extras.camera.matrixWorldInverse).z,
    );
    // The class comes home to it: it holds more light with each arrival and answers it with a small
    // pulse and ring. Before the last wave it breathes in: its light draws close, its size is its own.
    const { breath } = codaAt(extras.coda);
    const home = arrivals(
      homeClock(p, extras.coda),
      this.homecomings,
      { x: at[0], z: at[2] },
      focus,
    );
    pt.uGrow!.value = 1 + (0.3 * home.held + 0.16 * home.pulse) * (1 - breath);
    // Its light on the paper, while it is a lamp.
    this.lamp.set(
      at[0],
      at[2],
      show * (1 - ground),
      state.lampReach * (1 + 0.15 * home.held) * (1 - 0.6 * breath),
    );

    const pxPerUnit = h / (2 * Math.tan((FOV * Math.PI) / 360));
    // The room fades out behind the subject, however far a small screen pulls the camera back. In light
    // mode no light can go out over the plate, so there the paper's own white closes over it instead.
    const fog = this.scene.fog as Fog;
    const closing = extras.ink * ease(span(p, W.release));
    fog.near = (focus + 14) * (1 - closing) - 40 * closing;
    fog.far = (focus + 68) * (1 - closing) + 0.01 * closing;
    this.view.value.set(w * ratio, h * ratio);
    this.keepWordsClear(extras, w, h, ratio);

    const waves = [...extras.waves, ...home.rings, ...filmWaves].slice(
      0,
      MAX_WAVES,
    );
    waves.forEach((v, i) => {
      this.waveData[i]!.set(v.x, v.z, v.radius, v.strength);
      this.bandData[i] = v.band;
    });

    const pu = this.particleMat.uniforms;
    pu.uWaveCount!.value = waves.length;
    pu.uProgress!.value = p;
    pu.uInk!.value = extras.ink;
    // The demo draws the line where its sound has been, as the scroll does in Listen.
    const demo = extras.play;
    pu.uPlayReach!.value = demo ? drawnAt(demo.heard) : 0;
    pu.uPlayMix!.value = demo?.lit ?? 0;
    pu.uSpread!.value =
      state.spread + (LINE_SPREAD - state.spread) * (demo?.lit ?? 0);
    pu.uLift!.value = state.lift;
    pu.uSolid!.value = state.solid;
    pu.uLight!.value = light;
    pu.uPixelRatio!.value = ratio;
    pu.uPxPerUnit!.value = pxPerUnit;
    pu.uFocus!.value = focus;
    pu.uLens!.value = state.lens;
    const cursor = extras.cursor;
    (pu.uCursor!.value as Vector4).set(
      cursor?.[0] ?? 0,
      cursor?.[1] ?? 0,
      cursor ? 0.7 * (1 - state.solid) : 0,
      0.45,
    );
    // The way ahead shows once the camera has turned to it (nothing may give the turn away).
    pu.uFieldShow!.value = band(W.turnAround[1], 0.66, 0.81, 0.85, p);
    pu.uTrailShow!.value = band(W.turnAround[1], 0.645, 0.81, 0.85, p);

    // The axes come up as the camera draws back (or as Play does), and become the plate's own.
    const axes = this.axes.material.uniforms;
    axes.uShow!.value =
      Math.max(ease(span(p, [0.01, W.arrival[1]])), demo?.lit ?? 0) *
      (1 - state.solid);
    axes.uInk!.value = extras.ink;
    axes.uHalf!.value = Math.max(0.014, (0.8 * focus) / pxPerUnit);

    const hand = state.hand;
    const [hx, hz] = this.anchors.onPlate([hand.x, curveY(hand.x)]);
    this.hand.position.set(hx, paperY + ridge * state.lift + 0.03, hz);
    this.hand.material.uniforms.uShow!.value = hand.show;

    this.ringMat.uniforms.uWaveCount!.value = waves.length;
    this.ringMat.uniforms.uLight!.value = light;
    this.ringMat.uniforms.uInk!.value = extras.ink;

    const classShow = classShowAt(p);
    this.cardMat.uniforms.uProgress!.value = p;
    this.cardMat.uniforms.uShow!.value = classShow;
    this.cardMat.uniforms.uInk!.value = extras.ink;
    const line = this.cardLineMat.uniforms;
    line.uProgress!.value = p;
    line.uShow!.value = classShow;
    line.uInk!.value = extras.ink;
    line.uPixelRatio!.value = ratio;
    line.uPxPerUnit!.value = pxPerUnit;
    const students = this.studentMat.uniforms;
    students.uProgress!.value = p;
    students.uPixelRatio!.value = ratio;
    students.uPxPerUnit!.value = pxPerUnit;
    students.uInk!.value = extras.ink;
    students.uClassShow!.value = classShow;
    students.uMain!.value = state.point;

    // Only what shows is drawn. The desk in the dark is the night behind it, to the pixel.
    const { parts } = this;
    this.desk.visible = light > 0;
    parts.rings.visible = light < 1 || extras.ink > 0;
    parts.plate.visible = state.solid > 0 && p < W.release[1];
    this.axes.visible = axes.uShow!.value > 0;
    this.hand.visible = hand.show > 0;
    parts.line.visible = state.solid < 1;
    parts.field.visible = pu.uFieldShow!.value > 0;
    parts.trail.visible = pu.uTrailShow!.value > 0;
    parts.sheets.visible = parts.graphs.visible = classShow > 0;
    // The class's points outlast their sheets: they fly home through the dark.
    parts.class.visible = classShow > 0 || (p >= HOMING.start && home.held < 1);
  }

  /**
   * Tells the shaders which part of the screen is the picture's, in device pixels from the bottom
   * left, and where the words on the printed page stand. Edges that meet the screen's own edge do not
   * fade; a clear area nearly as wide as the screen (words above, picture below) fades only toward the
   * words.
   */
  private keepWordsClear(
    { clear, printWords }: FilmExtras,
    w: number,
    h: number,
    ratio: number,
  ): void {
    const FAR = 1e5;
    const [l, t, r, b] = clear ?? [0, 0, w, h];
    const wide = r - l > 0.7 * w;
    this.picture.set(
      wide || l <= 1 ? -FAR : l * ratio,
      b >= h - 1 ? -FAR : (h - b) * ratio,
      wide || r >= w - 1 ? FAR : r * ratio,
      t <= 1 ? FAR : (h - t) * ratio,
    );
    const room = Math.min(r - l, b - t);
    this.shared.uGap.value = Math.min(WORDS_GAP, 0.1 * room) * ratio;
    this.shared.uFeather.value = Math.min(180, 0.25 * room) * ratio;
    this.plateUniforms.uWords.value.forEach((box, i) => {
      const [x0, y0, x1, y1] = printWords[i] ?? [w + FAR, 0, w + FAR, 0];
      box.set(x0, h - y1, x1, h - y0).multiplyScalar(ratio);
    });
  }

  /** A wavefront sent from the point's current spot, for the idle pulse and the playing demo. */
  waveAt(x: number, age: number, strength: number): Wave {
    const [wx, wz] = this.anchors.onPlate([x, curveY(x)]);
    return { x: wx, z: wz, strength, ...waveSize(curveY(x), age) };
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
