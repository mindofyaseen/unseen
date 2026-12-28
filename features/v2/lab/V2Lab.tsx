"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ueb } from "@unseen/braille";
import { TOPICS, topicById } from "@unseen/curriculum";
import {
  AudioRenderer,
  Explorer,
  KEY_BINDINGS,
  SPEECH_LANGUAGE_KEY,
  SpeechBridge,
  curvesOf,
  keyToAction,
  presetById,
  presets,
  speakPoint,
  type ToneFrame,
} from "@unseen/engine";
import type { SceneLayer, TactileDoc } from "@unseen/tactile-schema";
import { calculusMusic } from "@/core/v2/calculus/music";
import { explainScene } from "@/core/v2/copilot/explain";
import { routeUtterance } from "@/core/v2/copilot/router";
import { MOLECULES, moleculeDoc } from "@/core/v2/chemistry/molecules";
import { V2_KEY_BINDINGS, isTypingTarget, v2KeyToAction, type V2Action } from "@/core/v2/keys/keymap";
import { V2_URDU_FIXED, announceLayer, layerHint, layerView } from "@/core/v2/layers/layers";
import { vertexMeaning } from "@/core/v2/layers/turn";
import { gateScene, type SceneGraph } from "@/core/v2/sceneGraph";
import { describeEchoes, sonarEchoes } from "@/core/v2/sonar/sonar";
import { textureGain } from "@/core/v2/textures/textures";
import { fingerX, tiltStep } from "@/core/v2/motion/tilt";
import { checkLink } from "@/core/v2/share/checkLink";
import { earconFor } from "@/core/v2/walk/earcons";
import { micStarting } from "@/components/lab/audioBus";
import { arbiter, joinAudioBus } from "../audio/arbiter";
import { V2Sound } from "../audio/player";
import { ExportPanel } from "../exports/ExportPanel";
import s from "./v2.module.css";

/** Elements that use keys themselves: a key there is theirs, not the diagram's. */
const TAKES_KEYS = "a[href], button, input, select, textarea, summary, [contenteditable], [role=button], [role=link], [role=menuitem], [role=tab], [role=slider], [role=textbox]";

/** How long the arrows rest before the position is said. */
const PAUSE_SAY_MS = 700;

const SHORT_HELP =
  "Keys: arrows move along the curve. L goes to the next key point. 1, 2 and 3 choose how much you hear. O gives an overview, S a sweep, P a sonar ping. W says where you are, R repeats. Press H again for every key.";

type Lang = "en" | "ur";

/** The diagram the address asks for: ?preset=, ?topic= or ?molecule=. */
function docFromUrl(q: { get: (k: string) => string | null }): { doc: TactileDoc; source: { kind: "preset" | "topic"; id: string } | null } {
  const topic = q.get("topic");
  const molecule = q.get("molecule");
  const preset = q.get("preset");
  if (topic && topicById(topic)) return { doc: topicById(topic)!.doc, source: { kind: "topic", id: topic } };
  if (molecule && moleculeDoc(molecule)) return { doc: moleculeDoc(molecule)!, source: null };
  const p = (preset && presetById(preset)) || presets()[0]!;
  return { doc: p.doc, source: { kind: "preset", id: p.doc.id } };
}

const readLang = (): Lang => {
  try {
    return localStorage.getItem(SPEECH_LANGUAGE_KEY) === "ur" ? "ur" : "en";
  } catch {
    return "en";
  }
};
const LANG_EVENT = "unseen:v2-lang";
const subscribeLang = (fn: () => void) => {
  addEventListener("storage", fn);
  addEventListener(LANG_EVENT, fn);
  return () => {
    removeEventListener("storage", fn);
    removeEventListener(LANG_EVENT, fn);
  };
};

/**
 * The Unseen 2.0 Lab (`/v2/lab`): the scene graph, three layers, the new keys, sonar, calculus
 * music, line textures, the Braille line, the export menu and the two tier co-pilot on one page.
 * Audio carries every feature; the text on the page says the same as the sound.
 */
export function V2Lab() {
  const polite = useRef<HTMLDivElement>(null);
  const assertive = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const exportHeading = useRef<HTMLHeadingElement>(null);
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const loaded = useMemo(() => docFromUrl(search), [search]);
  const [layer, setLayer] = useState<SceneLayer>(1);
  const lang = useSyncExternalStore(subscribeLang, readLang, () => "en" as Lang);
  const [exportParams, setExportParams] = useState<Readonly<Record<string, number>>>({});
  const [started, setStarted] = useState(false);
  const [at, setAt] = useState<[number, number] | null>(null);
  const [braille, setBraille] = useState<{ print: string; cells: string } | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [said, setSaid] = useState<string>("");
  const [ask, setAsk] = useState("");
  const [listening, setListening] = useState(false);
  const [tilt, setTilt] = useState(false);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const engine = useRef<{ explorer: Explorer; audio: AudioRenderer; speech: SpeechBridge; sound: V2Sound; last: ToneFrame | null; raf: number; t0: number; offs: (() => void)[] } | null>(null);

  useEffect(() => joinAudioBus(), []);

  /** The tilt marble tray (1.9). */
  useEffect(() => {
    if (!tilt) return;
    let gamma: number | null = null;
    let last = performance.now();
    let raf = 0;
    const onTilt = (ev: DeviceOrientationEvent) => (gamma = ev.gamma);
    const tick = () => {
      const e = engine.current;
      const now = performance.now();
      if (e && gamma !== null) {
        const { x } = loaded.doc.space;
        const nx = tiltStep(e.explorer.position[0], gamma, now - last, x.min, x.max);
        if (Math.abs(nx - e.explorer.position[0]) > 1e-9) e.explorer.command({ type: "moveTo", x: nx });
      }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    addEventListener("deviceorientation", onTilt);
    raf = requestAnimationFrame(tick);
    return () => {
      removeEventListener("deviceorientation", onTilt);
      cancelAnimationFrame(raf);
    };
  }, [tilt, loaded]);

  const gate = useMemo(() => (loaded ? gateScene(loaded.doc) : null), [loaded]);
  const scene: SceneGraph | null = gate?.ok ? gate.scene : null;
  const layerRef = useRef(layer);
  useEffect(() => {
    layerRef.current = layer;
  }, [layer]);

  const say = useCallback((text: string, priority: "polite" | "assertive" = "assertive") => {
    setSaid(text);
    const e = engine.current;
    if (e) e.speech.say({ text, priority });
    else if (assertive.current) assertive.current.textContent = text;
    // While the app talks, the tone and earcons duck (1.11). Speech length is about 65 ms a character.
    const release = arbiter.claim("speech");
    setTimeout(release, Math.min(8000, 400 + text.length * 65));
  }, []);

  const stop = useCallback(() => {
    const e = engine.current;
    if (!e) return;
    cancelAnimationFrame(e.raf);
    for (const off of e.offs) off();
    e.explorer.dispose();
    e.audio.detach();
    e.speech.detach();
    e.sound.stop();
    void e.audio.close();
    void e.sound.close();
    engine.current = null;
    setStarted(false);
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(async () => {
    if (!scene) return;
    stop();
    const explorer = new Explorer(loaded.doc);
    const audio = new AudioRenderer({ style: "musical" });
    const speech = new SpeechBridge({ mode: "screen-reader", politeRegion: polite.current, assertiveRegion: assertive.current });
    const sound = new V2Sound();
    const e = { explorer, audio, speech, sound, last: null as ToneFrame | null, raf: 0, t0: performance.now(), offs: [] as (() => void)[] };
    engine.current = e;
    speech.attach(explorer);
    e.offs.push(
      explorer.on("tone", (t) => (e.last = t)),
      explorer.on("cursor", ({ at: p }) => setAt([p[0], p[1]])),
      explorer.on("cue", (c) => {
        const v = layerView(scene, layerRef.current);
        // Layers decide which cues are heard (1.2): key points and axes from layer 2, the grid on layer 3.
        if ((c.kind === "landmark" || c.kind === "x-axis" || c.kind === "y-axis") && !v.keyPoints) return;
        if (c.kind === "grid" && !v.grid) return;
        // After "Vertex at 2, minus 1", say what a vertex is, so a newcomer knows it is the lowest point.
        if (c.kind === "landmark" && c.landmark) {
          const meaning = vertexMeaning(loaded.doc, c.landmark, explorer.params, lang);
          if (meaning) setTimeout(() => say(meaning, "polite"), 50);
        }
        if (c.kind === "element") {
          const el = loaded.doc.elements.find((x) => x.id === explorer.focusedElementId);
          if (el && (el.type === "node" || el.type === "edge")) {
            void sound.earcon(earconFor(el), c.pan);
            return;
          }
        }
        audio.playCue(c);
      }),
    );
    // The tone with its line style texture (1.7), and ducked under speech and the microphone (1.11).
    const loop = () => {
      const t = e.last;
      if (t) {
        const item = scene.items.find((i) => i.id === explorer.focusedElementId);
        const texture = textureGain(item?.lineStyle ?? "solid", performance.now() - e.t0);
        audio.setTone({ ...t, gain: t.gain * texture * arbiter.gainOf("tone") });
      }
      e.raf = requestAnimationFrame(loop);
    };
    try {
      await audio.start();
      await sound.start();
    } catch {
      say("Sound is blocked in this browser. Everything is still read aloud.");
    }
    e.raf = requestAnimationFrame(loop);
    setStarted(true);
    say(`${announceLayer(scene, layerRef.current, lang)} ${layerHint(scene, layerRef.current, lang)} Press O for an overview, H for the keys.`.replace(/\s+/g, " "));
    field.current?.focus();
  }, [loaded, scene, stop, say, lang]);

  const keyPointsOf = useCallback(
    (kinds: RegExp) => (scene ? scene.keyPoints.filter((k) => kinds.test(k.kind)).sort((a, b) => a.at[0] - b.at[0]) : []),
    [scene],
  );

  const jump = useCallback(
    (kinds: RegExp, back: boolean, none: string) => {
      const e = engine.current;
      if (!e || !scene) return;
      if (layerRef.current < 2) return say("Key points are on layer 2. Press 2 to add them.");
      const list = keyPointsOf(kinds);
      if (!list.length) return say(none);
      const x = e.explorer.position[0];
      const target = back ? [...list].reverse().find((k) => k.at[0] < x - 1e-9) ?? list.at(-1)! : list.find((k) => k.at[0] > x + 1e-9) ?? list[0]!;
      e.explorer.command({ type: "moveTo", x: target.at[0], y: target.at[1] });
      say(`${target.kind}, at ${speakPoint(target.at)}.`);
    },
    [scene, keyPointsOf, say],
  );

  const sweep = useCallback(
    async (id?: string) => {
      const e = engine.current;
      if (!e || !loaded) return;
      const curves = curvesOf(loaded.doc, e.explorer.params);
      const c = curves.find((x) => x.id === (id ?? e.explorer.focusedElementId)) ?? curves[0];
      if (!c) return say("This diagram has no curve to sweep. Walk it with the arrow keys.");
      say(`Sweep of ${c.label ?? c.id}: major chords above zero, minor below, faster where it is steep, a click at each quarter.`, "polite");
      await new Promise((r) => setTimeout(r, 1800));
      await e.sound.music(calculusMusic(c.f, c.a, c.b, loaded.doc.space, { durationMs: 5000 }), 5000);
    },
    [loaded, say],
  );

  const run = useCallback(
    async (a: V2Action) => {
      const e = engine.current;
      if (!loaded || !scene) return;
      switch (a.kind) {
        case "layer":
          setLayer(a.layer);
          layerRef.current = a.layer;
          return say(`${announceLayer(scene, a.layer, lang)} ${layerHint(scene, a.layer, lang)}`.trim());
        case "overview": {
          const lines = explainScene(loaded.doc, scene, lang);
          say(lines.slice(0, 3).join(" "));
          if (e) {
            await new Promise((r) => setTimeout(r, 4000));
            for (const c of curvesOf(loaded.doc, e.explorer.params).slice(0, 3)) await sweep(c.id);
            say(`${scene.keyPoints.length} key points. Press 2, then L or X, to visit them.`, "polite");
          }
          return;
        }
        case "sweep":
          return sweep();
        case "extreme":
          return jump(/^(min|max|vertex)$/, a.back, "This diagram has no highest or lowest point.");
        case "intersection":
          return jump(/^intersection$/, a.back, "No two curves meet here.");
        case "braille": {
          const id = e?.explorer.focusedElementId;
          const caption = scene.items.find((i) => i.id === id)?.brailleCaption;
          const text = caption ?? (e ? `x ${speakPoint(e.explorer.position)}` : loaded.doc.meta.title);
          const cells = ueb(text);
          setBraille({ print: text, cells });
          return say(`Braille line: ${text}.`);
        }
        case "sonar": {
          if (!e) return say("Press Start first.");
          const echoes = sonarEchoes(loaded.doc, e.explorer.position, e.explorer.params);
          const names = Object.fromEntries(loaded.doc.elements.map((x) => [x.id, x.label ?? x.id]));
          await e.sound.echoes(echoes);
          return say(describeEchoes(echoes, names), "polite");
        }
        case "export":
          setExportParams({ ...(e?.explorer.params ?? {}) });
          setShowExport(true);
          setTimeout(() => exportHeading.current?.focus(), 50);
          return say("Export menu. Tab to choose a file.");
        case "language": {
          const next: Lang = lang === "en" ? "ur" : "en";
          try {
            localStorage.setItem(SPEECH_LANGUAGE_KEY, next);
          } catch {
            // Private mode: the choice lasts for this page only.
          }
          dispatchEvent(new Event(LANG_EVENT));
          return say(next === "ur" ? V2_URDU_FIXED[0]![1] : "Speaking English now.");
        }
      }
    },
    [loaded, scene, lang, say, sweep, jump],
  );

  const helpTimes = useRef(0);
  const movedByKey = useRef(0);
  const hasCurves = useMemo(() => (loaded ? curvesOf(loaded.doc, {}).length > 0 : false), [loaded]);
  const onKey = useCallback(
    (ev: Pick<KeyboardEvent, "key" | "code" | "shiftKey" | "ctrlKey" | "altKey" | "metaKey" | "target" | "preventDefault">) => {
      if (isTypingTarget(ev.target as HTMLElement)) return;
      const e = engine.current;
      const input = { key: ev.key, code: ev.code, shiftKey: ev.shiftKey, ctrlKey: ev.ctrlKey, altKey: ev.altKey, metaKey: ev.metaKey };
      const mode = e?.explorer.currentMode ?? "trace";
      const v2 = v2KeyToAction(input, mode);
      if (v2) {
        ev.preventDefault();
        if (!e && v2.kind !== "language" && v2.kind !== "export" && v2.kind !== "layer") return void start();
        return void run(v2);
      }
      const action = keyToAction(input, mode);
      if (!action) return;
      ev.preventDefault();
      if (!e) return void start();
      if (action.kind === "command") {
        const cmd = action.command;
        // Arrows and Home or End carry only the tone; a pause then says where you are (persona simulator).
        if (/^(Arrow|Home$|End$)/.test(ev.key)) movedByKey.current = Date.now();
        if ((cmd.type === "nextLandmark" || cmd.type === "prevLandmark") && layerRef.current < 2) return say("Key points are on layer 2. Press 2 to add them.");
        e.explorer.command(cmd);
      } else if (action.kind === "repeat") e.speech.repeat();
      else if (action.kind === "help") {
        // Short first: a long list read aloud is hard to hold (persona simulator, 2026-12-28). H again reads every key.
        helpTimes.current++;
        say(helpTimes.current % 2 === 1 ? SHORT_HELP : `Keys: ${[...KEY_BINDINGS.slice(0, 5), ...V2_KEY_BINDINGS].map((b) => `${b.keys}, ${b.action}`).join(". ")}.`);
      }
      else if (action.kind === "lock") e.explorer.command({ type: "whereAmI" });
      else say("Marks and connections are for homework. Open the homework page to answer.");
    },
    [run, start, say],
  );

  // A key pressed while nothing that takes keys has focus (the page just opened, or a heading after a link)
  // goes to the diagram, and focus moves there, so no press is lost (persona simulator, 2026-12-28).
  useEffect(() => {
    const onWindowKey = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      if (!field.current || ev.defaultPrevented || (el && (field.current.contains(el) || el.closest(TAKES_KEYS)))) return;
      const input = { key: ev.key, code: ev.code, shiftKey: ev.shiftKey, ctrlKey: ev.ctrlKey, altKey: ev.altKey, metaKey: ev.metaKey };
      if (ev.key === "Tab" || (!v2KeyToAction(input) && !keyToAction(input, engine.current?.explorer.currentMode ?? "trace"))) return;
      field.current.focus();
      onKey(ev);
    };
    window.addEventListener("keydown", onWindowKey);
    return () => window.removeEventListener("keydown", onWindowKey);
  }, [onKey]);

  // Where you are, said once when the arrows stop for a moment: politely, so it never cuts in.
  useEffect(() => {
    // Only where places have a meaning: on a curve, not between atoms or boxes.
    if (!at || !hasCurves || Date.now() - movedByKey.current > 400) return;
    const t = setTimeout(() => say(`At ${speakPoint(at)}.`, "polite"), PAUSE_SAY_MS);
    return () => clearTimeout(t);
  }, [at, say, hasCurves]);

  const askNow = useCallback(
    async (text: string) => {
      const r = routeUtterance(text);
      if (r.kind === "empty") return;
      if (r.kind === "v2") return void run(r.action);
      const e = engine.current;
      if (r.kind === "voice") {
        const a = r.action;
        if (a.kind === "command" && e) return e.explorer.command(a.command);
        if (a.kind === "repeat" && e) return e.speech.repeat();
        if (a.kind === "start") return void start();
        if (a.kind === "stop") return stop();
        return say("That command works on the other pages. Here, try overview, layer two, sonar or a question.");
      }
      if (!loaded?.source) return say("Questions to the tutor work for library and lesson diagrams. This one is explained by O.");
      say("Asking the tutor.", "polite");
      try {
        const res = await fetch("/api/tutor", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ source: loaded.source, question: r.question, history: [], cursor: e ? [e.explorer.position[0], e.explorer.position[1]] : null, language: lang }),
        });
        const body = (await res.json().catch(() => ({}))) as { answer?: string };
        say(res.ok && body.answer ? body.answer : "The tutor could not answer just now. Press O for the overview.");
      } catch {
        say("The tutor is not reachable offline. Overview, layers, sonar and sweep still work.");
      }
    },
    [run, start, stop, say, loaded, lang],
  );

  /** Push to talk: the microphone ducks every other sound while it listens (2.3). */
  const listen = useCallback(() => {
    type Rec = { lang: string; interimResults: boolean; onresult: (ev: { results: { 0: { transcript: string } }[] }) => void; onend: () => void; onerror: () => void; start: () => void };
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) return say("This browser cannot listen. Type the command in the box instead.");
    micStarting();
    const release = arbiter.claim("mic");
    const rec = new Ctor();
    rec.lang = lang === "ur" ? "ur-PK" : "en-US";
    rec.interimResults = false;
    setListening(true);
    const done = () => {
      release();
      setListening(false);
    };
    rec.onresult = (ev) => {
      const text = ev.results[0]?.[0]?.transcript ?? "";
      setAsk(text);
      done();
      void askNow(text);
    };
    rec.onend = done;
    rec.onerror = done;
    rec.start();
  }, [lang, say, askNow]);

  /** Finger on glass (1.8): the finger's place across the box is x; the sound follows at once. */
  const onPointer = (ev: React.PointerEvent<HTMLDivElement>) => {
    const e = engine.current;
    if (!e || (ev.pointerType === "mouse" && ev.buttons === 0)) return;
    const { x } = loaded.doc.space;
    e.explorer.command({ type: "moveTo", x: fingerX(ev.clientX, ev.currentTarget.getBoundingClientRect(), x.min, x.max) });
  };

  const toggleTilt = async () => {
    if (tilt) return setTilt(false);
    const D = (globalThis as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (!D) return say("This device has no tilt sensor. Use the arrow keys or your finger.");
    if (D.requestPermission && (await D.requestPermission().catch(() => "denied")) !== "granted") return say("Tilt needs permission. Allow motion and orientation for this site.");
    if (!engine.current) await start();
    setTilt(true);
    say("Tilt on. Hold the phone flat, then tilt left or right to roll along the curve.");
  };

  const share = async () => {
    const link = await checkLink(location.origin, loaded.doc);
    setShareLink(link);
    try {
      await navigator.clipboard.writeText(link);
      say("Check link copied. Send it to your teacher.");
    } catch {
      say("Check link made. It is in the box below.");
    }
  };

  const choose = (value: string) => {
    const [kind, id] = value.split(":") as [string, string];
    stop();
    setBraille(null);
    setShowExport(false);
    router.replace(`${pathname}?${kind}=${encodeURIComponent(id)}`, { scroll: false });
  };
  const current = loaded.source ? `${loaded.source.kind}:${loaded.source.id}` : `molecule:${loaded.doc.id}`;

  return (
    <main id="main" className={s.page} lang="en">
      <h1>Unseen 2.0 Lab</h1>
      <p>Hear a diagram in layers: the shape first, then the axes and key points, then every detail. Every sound is also said in words.</p>

      <div className={s.row}>
        <label htmlFor="v2-doc">Diagram</label>
        <select id="v2-doc" value={current} onChange={(ev) => choose(ev.target.value)}>
          <optgroup label="Examples">
            {presets().map((p) => (
              <option key={p.doc.id} value={`preset:${p.doc.id}`}>{p.doc.meta.title}</option>
            ))}
          </optgroup>
          <optgroup label="Molecules">
            {MOLECULES.map((m) => (
              <option key={m.id} value={`molecule:${m.id}`}>{m.title}</option>
            ))}
          </optgroup>
          <optgroup label="Lessons">
            {TOPICS.map((t) => (
              <option key={t.id} value={`topic:${t.id}`}>{t.title}</option>
            ))}
          </optgroup>
        </select>
        <button type="button" onClick={() => void (started ? stop() : start())} disabled={!scene}>
          {started ? "Stop" : "Start"}
        </button>
      </div>

      {gate && !gate.ok && (
        <div role="alert">
          <p>This diagram did not pass the check, so it is not played or exported:</p>
          <ul>{gate.issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>
        </div>
      )}

      {scene && (
        <>
          <div
            ref={field}
            className={s.field}
            tabIndex={0}
            role="application"
            aria-roledescription="sound diagram"
            aria-label={`${loaded.doc.meta.title}. Layer ${layer}. Press Start or any arrow key, then H for the keys.`}
            onKeyDown={onKey}
            onPointerDown={onPointer}
            onPointerMove={onPointer}
            style={{ touchAction: "none" }}
          >
            <ul className={s.status} aria-hidden="true">
              <li>Layer {layer} of 3</li>
              <li>Speech: {lang === "ur" ? "Urdu" : "English"}</li>
              <li>{at ? `At ${speakPoint(at)}` : "Not started"}</li>
            </ul>
            <p aria-hidden="true">{said}</p>
          </div>

          <div className={s.row} role="group" aria-label="Layers">
            {([1, 2, 3] as const).map((n) => (
              <button key={n} type="button" aria-pressed={layer === n} onClick={() => void run({ kind: "layer", layer: n })}>
                Layer {n}
              </button>
            ))}
            <button type="button" onClick={() => void run({ kind: "overview" })} disabled={!started}>Overview (O)</button>
            <button type="button" onClick={() => void run({ kind: "sonar" })} disabled={!started}>Sonar (P)</button>
            <button type="button" onClick={() => void run({ kind: "sweep" })} disabled={!started}>Sweep (S)</button>
            <button type="button" onClick={() => void run({ kind: "braille" })}>Braille line (B)</button>
            <button type="button" onClick={() => void run({ kind: "export" })}>Export (E)</button>
            <button type="button" onClick={() => void run({ kind: "language" })}>Language (Alt+U)</button>
            <button type="button" aria-pressed={tilt} onClick={() => void toggleTilt()}>Tilt to move</button>
            <button type="button" onClick={() => void share()}>Share a check link</button>
          </div>
          {shareLink && (
            <div className={s.row}>
              <label htmlFor="v2-share">Check link for the teacher</label>
              <input id="v2-share" type="text" readOnly value={shareLink} onFocus={(ev) => ev.currentTarget.select()} />
            </div>
          )}

          <form
            className={s.row}
            onSubmit={(ev) => {
              ev.preventDefault();
              void askNow(ask);
            }}
          >
            <label htmlFor="v2-ask">Say or type a command or a question</label>
            <input id="v2-ask" type="text" value={ask} onChange={(ev) => setAsk(ev.target.value)} placeholder="layer two, what is near me, why does it turn here" />
            <button type="submit">Go</button>
            <button type="button" onClick={listen} aria-pressed={listening}>{listening ? "Listening" : "Speak (V)"}</button>
          </form>

          {braille && (
            <section aria-labelledby="v2-braille" className={s.panel}>
              <h2 id="v2-braille">Braille line</h2>
              <p className={s.braille} aria-hidden="true">{braille.cells}</p>
              <p>{braille.print}</p>
            </section>
          )}

          {showExport && <ExportPanel ref={exportHeading} doc={loaded.doc} params={exportParams} say={say} />}

          <section aria-labelledby="v2-keys" className={s.panel}>
            <h2 id="v2-keys">Keys</h2>
            <ul className={s.keys}>
              {[...KEY_BINDINGS, ...V2_KEY_BINDINGS].map((b) => (
                <li key={b.keys}><strong>{b.keys}</strong>: {b.action}</li>
              ))}
            </ul>
          </section>
        </>
      )}

      <div ref={polite} aria-live="polite" className={s.sr} />
      <div ref={assertive} id="v2-assertive" aria-live="assertive" className={s.sr} />
    </main>
  );
}
