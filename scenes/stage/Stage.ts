import {
  HalfFloatType,
  NeutralToneMapping,
  NoToneMapping,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
  type Scene,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  stage as store,
  type LabView,
  type StageState,
} from "@/components/stage/store";
import { WAVE_AT, codaAt } from "../film/coda";
import { FilmWorld } from "../film/FilmWorld";
import {
  ease,
  FILM_DOC_ID,
  FILM_X,
  FOV,
  IDLE_PERIOD,
  W,
  filmState,
  filmWaves,
  idleStrength,
  playCam,
  pointXAt,
  span,
  type CameraPose,
  type Vec3,
  type Wave,
} from "../film/director";
import { labPose } from "../lab/fit";
import { LabWorld, PAPER_Y } from "../lab/LabWorld";
import { plotOf } from "../lab/plot";
import { FILM_GRAIN, FinishPass } from "./FinishPass";
import { stepBetween } from "./clock";
import { framing } from "./framing";
import {
  TIER_SETTINGS,
  demote,
  pixelRatioFor,
  tierFromGpu,
  type Tier,
} from "./tier";

/** While Play sounds, its point sends a ring this often, in seconds: as many as the scroll sends on the line. */
const PLAY_RING = 0.43;

/** The resting point's breath has faded by this progress: from then on the scroll moves it. */
const BREATH_ENDS = 0.02;

/** Reads the GPU on a throwaway context, so the real renderer gets a clean canvas. */
export function detectTier(): Tier {
  const probe = document.createElement("canvas");
  const gl = probe.getContext("webgl2");
  if (!gl) return 0;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(
    info
      ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER),
  );
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  const coarse = matchMedia("(pointer: coarse)").matches;
  const phone = coarse && Math.min(screen.width, screen.height) < 820;
  const tier = tierFromGpu(name, { mobile: phone });
  return coarse && tier > 2 ? 2 : tier;
}

/** The same graph handing over between pages (Motion Guide G): only the camera moves. */
const SAME_GRAPH_SECONDS = 0.3;
/** A page that asks for nothing this long has really left (not just between two pages' mounts). */
const LEAVE_GRACE_MS = 400;

/**
 * What the canvas shows: the Home film, the film's camera coming down onto a Lab's plot box (the
 * handover), the Lab's 3D relief view, or nothing (the canvas sleeps; the Lab draws its own plot).
 */
export type StageScene = "film" | "handover" | "relief";

/** A camera the way the stage sets it: pose plus the view offset that centres the subject. */
interface Shot {
  pos: Vec3;
  target: Vec3;
  offsetX: number;
  offsetY: number;
}

const mix3 = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/**
 * The one persistent canvas behind every page. It renders the Home film while a film is on the
 * page, a page's Diagram Lab while one is open, and sleeps otherwise. Between them it morphs: the
 * camera travels from the last shot to the new one and the shape loosens and re-forms. The engine
 * and the scroll are the only inputs; it never invents data.
 */
export class Stage {
  private readonly renderer: WebGLRenderer;
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 200);
  private world!: FilmWorld;
  private composer!: EffectComposer;
  private lab: LabWorld | null = null;
  private labComposer: EffectComposer | null = null;
  private tier: Exclude<Tier, 0>;
  private raf = 0;
  private last = performance.now();
  private readonly born = performance.now();
  private progress = 0;
  private frames: number[] = [];
  private pointer: Vector2 | null = null;
  private readonly raycaster = new Raycaster();
  private readonly paperPlane = new Plane(new Vector3(0, 1, 0), 0);
  private playWaves: { x: number; born: number }[] = [];
  private lastPlayEmit = 0;
  /** 0 to 1: while the demo plays, the camera eases out to see the whole curve. */
  private playMix = 0;
  /** 0 to 1: eases between the dark world and light mode. */
  private ink = 0;
  private bloom: UnrealBloomPass | null = null;
  /** The part of the screen the picture lives in (from the page), and the film framing derived from it. */
  private clear: [number, number, number, number] | null = null;
  /** The coda at the last drawn frame. */
  private lastCoda = 0;
  /** Where the demo's sound last was, so its picture can hand back to the film smoothly. */
  /** Where the point was drawn on its line, and how far it still has to glide to where it is due. */
  private pointX = FILM_X[0];
  private glide = 0;
  private sounding = false;
  /** Set by anything that changes the picture (pointer, resize, tier); cleared after a render. */
  private dirty = true;
  /** What the last drawn frame showed, the camera it used and where the point was. */
  private drawn: StageScene | null = null;
  private shot: Shot | null = null;
  private quietSince = 0;
  /** The film's camera travelling down onto a Lab's plot box (Motion Guide G). */
  private travel: { from: Shot; start: number; seconds: number } | null = null;
  private labView: LabView | null = null;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    tier: Exclude<Tier, 0>,
    private readonly onReady: () => void,
    private readonly onLost: () => void,
    private readonly onScene: (scene: StageScene | null) => void,
  ) {
    this.tier = tier;
    this.renderer = new WebGLRenderer({
      canvas,
      // The pictures are smoothed where they are drawn (see picture()), not on the way to the screen.
      antialias: false,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.build();

    const onResize = () => {
      this.resize();
      this.dirty = true;
    };
    const onMove = (e: PointerEvent) => {
      this.pointer = new Vector2(
        (e.clientX / innerWidth) * 2 - 1,
        -(e.clientY / innerHeight) * 2 + 1,
      );
      this.dirty = true;
    };
    const onLeave = () => {
      this.pointer = null;
      this.dirty = true;
    };
    const onLostContext = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(this.raf);
      this.onLost();
    };
    // The browser gives the graphics back: everything is built again from the page's own state, never
    // from an old frame (Motion Guide, "Device pressure").
    const onRestoredContext = () => {
      this.build();
      this.drawn = null;
      this.shot = null;
      this.travel = null;
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
      this.onReady();
    };
    addEventListener("resize", onResize);
    addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("webglcontextlost", onLostContext);
    canvas.addEventListener("webglcontextrestored", onRestoredContext);
    this.offs.push(
      () => removeEventListener("resize", onResize),
      () => removeEventListener("pointermove", onMove),
      () => document.removeEventListener("pointerleave", onLeave),
      () => canvas.removeEventListener("webglcontextlost", onLostContext),
      () =>
        canvas.removeEventListener("webglcontextrestored", onRestoredContext),
    );
    this.raf = requestAnimationFrame(this.tick);
    // Built and compiled: the stage can draw from the next frame on.
    this.onReady();
  }

  private build(): void {
    const settings = TIER_SETTINGS[this.tier];
    this.world?.dispose();
    this.composer?.dispose();
    this.lab?.dispose();
    this.labComposer?.dispose();
    this.lab = null;
    this.labComposer = null;
    this.world = new FilmWorld(settings);
    this.bloom = settings.bloom
      ? new UnrealBloomPass(new Vector2(512, 512), 0.55, 0.5, 0.82)
      : null;
    this.composer = this.picture(this.world, this.bloom, FILM_GRAIN);
    this.resize();
    // Compile every material now, behind the still figure, so the field and the class never stutter
    // the first time they appear.
    this.renderer.compile(this.world.scene, this.camera);
    this.renderer.compile(this.world.overlay, this.camera);
    this.dirty = true;
  }

  /** The passes of one world: its scene, smoothed at its edges, the bloom if the tier has it, the finish. */
  private picture(
    world: { scene: Scene; overlay: Scene },
    bloom: UnrealBloomPass | null = null,
    grain = 0,
  ): EffectComposer {
    const composer = new EffectComposer(
      this.renderer,
      new WebGLRenderTarget(1, 1, {
        type: HalfFloatType,
        samples: TIER_SETTINGS[this.tier].samples,
      }),
    );
    composer.addPass(new RenderPass(world.scene, this.camera));
    if (bloom) composer.addPass(bloom);
    composer.addPass(new FinishPass(world.overlay, this.camera, grain));
    return composer;
  }

  /** The Lab's world and its passes, made the first time a page opens a Lab. */
  private labWorld(): { lab: LabWorld; composer: EffectComposer } {
    if (!this.lab || !this.labComposer) {
      this.lab = new LabWorld();
      this.labComposer = this.picture(this.lab);
      this.resize();
    }
    return { lab: this.lab, composer: this.labComposer };
  }

  private resize(): void {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    const ratio = pixelRatioFor(
      w,
      h,
      devicePixelRatio || 1,
      TIER_SETTINGS[this.tier].maxPixelRatio,
    );
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    for (const c of [this.composer, this.labComposer]) {
      c?.setPixelRatio(ratio);
      c?.setSize(w, h);
    }
    this.camera.aspect = w / h;
    this.frameSubject();
  }

  private get view(): { w: number; h: number } {
    return {
      w: this.canvas.clientWidth || innerWidth,
      h: this.canvas.clientHeight || innerHeight,
    };
  }

  /**
   * The film's subject sits at the centre of the area the page's text leaves clear (measured by the
   * page), and the camera pulls back when that area is small. Text never covers the picture.
   */
  private frameSubject(): void {
    const { w, h } = this.view;
    const f = framing(w, h, this.clear);
    this.setOffset(f.offsetX, f.offsetY);
  }

  private setOffset(x: number, y: number): void {
    const { w, h } = this.view;
    this.camera.setViewOffset(w, h, x, y, w, h);
    this.camera.updateProjectionMatrix();
  }

  private readonly tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = stepBetween(this.last, now);
    this.last = now;
    const s = store.get();
    const want = s.film !== null ? "film" : s.lab ? "lab" : null;
    if (!want) {
      // Nothing to draw. Between two pages' mounts this lasts a frame; after the grace the canvas
      // has really been left, and it sleeps until something asks again.
      this.quietSince ||= now;
      if (this.drawn && now - this.quietSince > LEAVE_GRACE_MS) this.show(null);
      this.dirty = true;
      return;
    }
    this.quietSince = 0;
    const lastInk = this.ink;
    this.ink += ((s.lightsOn ? 1 : 0) - this.ink) * (1 - Math.exp(-dt * 6));
    const inkMoving = Math.abs(this.ink - lastInk) > 1e-4;
    const frame =
      want === "film"
        ? {
            scene: "film" as const,
            drew: this.filmFrame(s, now, dt, inkMoving),
          }
        : this.labFrame(s, now, dt, inkMoving);
    if (!frame.drew) {
      if (!frame.scene) this.show(null);
      return;
    }
    this.show(frame.scene);
    this.sampleFrame(dt * 1000);
  };

  private show(scene: StageScene | null): void {
    if (scene === this.drawn) return;
    this.drawn = scene;
    this.onScene(scene);
  }

  /** One frame of the Home film. Returns false when nothing changed, so nothing was drawn. */
  private filmFrame(
    s: StageState,
    now: number,
    dt: number,
    inkMoving: boolean,
  ): boolean {
    if (this.drawn !== "film") {
      // Back on Home: the film is a pure function of scroll, so it simply resumes, framed afresh.
      this.clipTo(null);
      this.travel = null;
      this.clear = null;
      this.dirty = true;
      // It starts where the page already is, not at the opening: a reload keeps its scroll, and Play
      // may be sounding before the canvas could draw.
      this.progress = s.film!;
      this.playMix = s.playX !== null ? 1 : 0;
      this.sounding = s.playing;
      this.glide = 0;
    }
    // The page draws the last wave over the canvas; once its paper covers the screen, nothing is left to
    // draw here, and until then the picture under it no longer changes.
    if (codaAt(s.coda).wave >= 1) return false;
    const coda = Math.min(s.coda, WAVE_AT);
    // Wheel smoothing happens in the page scroll itself; this light damping only absorbs frame jitter.
    const lastProgress = this.progress;
    const lastMix = this.playMix;
    this.progress += (s.film! - this.progress) * (1 - Math.exp(-dt * 24));
    if (s.clear !== this.clear) {
      this.clear = s.clear;
      this.frameSubject();
      this.dirty = true;
    }
    const time = now / 1000;
    const state = filmState(this.progress, this.world.anchors);
    if (this.bloom) {
      // Light glows in the dark only. Lit paper is bright without any glow: the page, the class's sheets.
      const lit = Math.max(state.ground, this.ink);
      this.bloom.strength = 0.55 * (1 - ease(span(lit, [0, 0.3])));
      this.bloom.enabled = this.bloom.strength > 0;
    }

    const extra: Wave[] = [];
    // Where the point is on its line: with the sound while Play sounds, else where the scroll has it. When
    // one takes over from the other the point glides across, along the line; it never jumps.
    const demo = s.playX;
    this.playMix +=
      ((demo !== null ? 1 : 0) - this.playMix) * (1 - Math.exp(-dt * 3));
    const due =
      s.playing && demo !== null ? demo : pointXAt(this.progress, demo);
    if (s.playing !== this.sounding) {
      this.sounding = s.playing;
      this.glide = this.pointX - due;
    }
    this.glide *= Math.exp(-dt * 7);
    if (Math.abs(this.glide) < 1e-3) this.glide = 0;
    const pointX = due + this.glide;

    // The breath of the resting point, at the opening and after Play, until the scroll moves it. In step
    // with the page's first frame, so the wave it drew carries on (PLAN 5b, "Before the film starts").
    const breath = (now - s.pulseStart) / 1000 / IDLE_PERIOD;
    const resting = 1 - this.progress / BREATH_ENDS;
    if (resting > 0 && breath >= 0 && !s.playing) {
      const phase = breath - Math.floor(breath);
      extra.push(
        this.world.waveAt(
          pointX,
          phase * IDLE_PERIOD,
          idleStrength(phase) * resting,
        ),
      );
    }
    if (s.playing && s.playX !== null && time - this.lastPlayEmit > PLAY_RING) {
      this.playWaves.push({ x: s.playX, born: time });
      this.lastPlayEmit = time;
    }
    this.playWaves = this.playWaves.filter((w) => time - w.born < 1.6);
    for (const w of this.playWaves)
      extra.push(
        this.world.waveAt(
          w.x,
          time - w.born,
          0.9 * (1 - (time - w.born) / 1.6) ** 2,
        ),
      );

    // Draw only when the picture changes: scroll, light mode, the demo, the opening pulse, the
    // pointer, a resize. A still page stays still and costs nothing.
    const changing =
      Math.abs(this.progress - lastProgress) > 1e-6 ||
      coda !== this.lastCoda ||
      inkMoving ||
      Math.abs(this.playMix - lastMix) > 1e-4 ||
      pointX !== this.pointX ||
      s.playing ||
      this.playWaves.length > 0 ||
      resting > 0;
    if (!changing && !this.dirty) return false;
    this.dirty = false;
    this.lastCoda = coda;
    this.pointX = pointX;
    // Play is seen in the film's own shot of the graph. The scroll reaches that shot as the hero leaves, so
    // until then Play keeps it, and after that there is nothing left to blend: the graph never stirs.
    const k = this.progress < W.listen[1] ? this.playMix : 0;
    const shot = playCam(this.world.anchors);
    this.placeFilmCamera(
      {
        pos: mix3(state.camera.pos, shot.pos, k),
        target: mix3(state.camera.target, shot.target, k),
      },
      state.fit + (1 - state.fit) * k,
      state.tall,
    );
    this.camera.updateMatrixWorld();
    let cursor: [number, number] | null = null;
    if (this.pointer) {
      this.paperPlane.constant = -this.world.anchors.paperY;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hit = this.raycaster.ray.intersectPlane(
        this.paperPlane,
        new Vector3(),
      );
      if (hit) cursor = [hit.x, hit.z];
    }

    this.world.update(
      state,
      {
        pixelRatio: this.renderer.getPixelRatio(),
        camera: this.camera,
        view: this.view,
        clear: this.clear,
        printWords: s.printWords,
        waves: extra,
        cursor,
        pointX,
        play:
          demo === null
            ? null
            : { heard: Math.max(s.playHeard, pointX), lit: this.playMix },
        ink: this.ink,
        coda,
      },
      filmWaves(this.progress, this.world.anchors, demo),
    );
    this.renderer.toneMapping = NeutralToneMapping;
    this.composer.render(dt);
    return true;
  }

  /**
   * A smaller clear area sees the subject from further back, so it still fits. `fit` 0 keeps a shot
   * of the point alone close on every screen; 1 fits a whole graph. `tall` as in `framing`.
   */
  private placeFilmCamera(
    { pos, target }: CameraPose,
    fit: number,
    tall: number,
  ): void {
    const { w, h } = this.view;
    const f = framing(w, h, this.clear, tall);
    const t = new Vector3(...target);
    const p = new Vector3(...pos)
      .sub(t)
      .multiplyScalar(1 + (f.pullBack - 1) * fit)
      .add(t);
    this.camera.position.copy(p);
    this.camera.lookAt(t);
    this.shot = {
      pos: [p.x, p.y, p.z],
      target: [...target],
      offsetX: f.offsetX,
      offsetY: f.offsetY,
    };
  }

  /**
   * A frame on a Lab page. The Lab draws its own plot (so it lines up on every screen and scrolls with
   * the page); the canvas draws only two moments: arriving from the film with its own graph, the film's
   * camera comes down onto the plot box over 300 ms (Motion Guide G) and hands over to the plot; and the
   * 3D relief view, on request. Otherwise it sleeps.
   */
  private labFrame(
    s: StageState,
    now: number,
    dt: number,
    inkMoving: boolean,
  ): { scene: StageScene | null; drew: boolean } {
    const view = s.lab!;
    const { w, h } = this.view;
    const box = s.clear ?? [0, 0, w, h];
    if (
      this.drawn === "film" &&
      !this.travel &&
      this.shot &&
      view.doc.id === FILM_DOC_ID
    )
      this.travel = {
        from: this.shot,
        start: now,
        seconds: SAME_GRAPH_SECONDS,
      };
    if (this.travel) {
      const k = ease(
        Math.min(1, (now - this.travel.start) / (this.travel.seconds * 1000)),
      );
      const target = labPose(
        plotOf(view.doc, view.params).region,
        box,
        { w, h },
        this.camera.fov,
        PAPER_Y,
      );
      const from = this.travel.from;
      this.aim({
        pos: mix3(from.pos, target.pos, k),
        target: mix3(from.target, target.target, k),
        offsetX: from.offsetX + (target.offsetX - from.offsetX) * k,
        offsetY: from.offsetY + (target.offsetY - from.offsetY) * k,
      });
      this.renderer.toneMapping = NeutralToneMapping;
      this.composer.render(dt);
      if (k < 1) return { scene: "handover", drew: true };
      this.travel = null;
      return { scene: null, drew: false };
    }

    const { lab, composer } = this.labWorld();
    if (!view.relief && lab.reliefLevel === 0) {
      this.clipTo(null);
      return { scene: null, drew: false };
    }
    const changed =
      this.dirty ||
      view !== this.labView ||
      s.clear !== this.clear ||
      inkMoving ||
      lab.reliefLevel !== (view.relief ? 1 : 0);
    this.labView = view;
    this.clear = s.clear;
    if (!changed) return { scene: "relief", drew: false };
    this.dirty = false;
    const pose = labPose(
      lab.plateRegion(view),
      box,
      { w, h },
      this.camera.fov,
      PAPER_Y,
      lab.reliefLevel,
    );
    lab.update(view, {
      dt,
      ink: this.ink,
      pixelRatio: this.renderer.getPixelRatio(),
      distance: pose.distance,
    });
    this.aim(pose);
    // The plate stays inside the plot box: nothing of it runs under the page's words.
    this.clipTo(box);
    // The Lab's paper and night are the page's own colours, so the canvas meets the HTML without a seam.
    this.renderer.toneMapping = NoToneMapping;
    composer.render(dt);
    return {
      scene: lab.reliefLevel > 0 ? "relief" : null,
      drew: lab.reliefLevel > 0,
    };
  }

  /** Limit what the canvas shows to a box on the screen, or show all of it again. */
  private clipTo(box: [number, number, number, number] | null): void {
    const { w, h } = this.view;
    const clip = box
      ? `inset(${box[1]}px ${w - box[2]}px ${h - box[3]}px ${box[0]}px round 12px)`
      : "";
    if (this.canvas.style.clipPath !== clip) this.canvas.style.clipPath = clip;
  }

  private aim(shot: Shot): void {
    this.setOffset(shot.offsetX, shot.offsetY);
    this.camera.position.set(...shot.pos);
    this.camera.lookAt(new Vector3(...shot.target));
    this.shot = shot;
  }

  private sampleFrame(ms: number): void {
    if (this.frames.length >= 90) return;
    this.frames.push(ms);
    if (this.frames.length < 90) return;
    const settled = this.frames.slice(30);
    const average = settled.reduce((a, b) => a + b, 0) / settled.length;
    const next = demote(this.tier, average);
    if (next !== this.tier && next !== 0) {
      this.tier = next;
      this.build();
      this.drawn = null;
      this.labView = null;
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    for (const off of this.offs) off();
    this.world.dispose();
    this.composer.dispose();
    this.lab?.dispose();
    this.labComposer?.dispose();
    this.renderer.dispose();
  }
}
