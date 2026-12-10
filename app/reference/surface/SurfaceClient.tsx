"use client";

import { useEffect, useRef, useState } from "react";
import { AudioRenderer, SURFACE_PRESETS, SpeechBridge, buildSurface, sonifyFor, sweepSeconds, type Surface } from "@unseen/engine";
import { loadSoundProfile } from "../../_preview/soundProfile";

/**
 * Hearing a 3D surface (product review idea E, ADR-036). Temporary preview UI: the frontend team
 * owns the final design. Audio carries everything: the arrow keys walk the grid, pitch is height,
 * R and C play the current row and column, Enter says where you are and which way is uphill.
 */

const KEYS = "Arrows move. Enter: where am I and which way is uphill. R: play this row. C: play this column. D: describe the surface. H: go to the highest point. L: go to the lowest point. Escape: stop.";

export default function SurfaceClient() {
  const [expr, setExpr] = useState<string>(SURFACE_PRESETS[0]!.expr);
  const [surface, setSurface] = useState<Surface | null>(null);
  const [error, setError] = useState("");
  const [cell, setCell] = useState({ i: 10, j: 10 });
  const [active, setActive] = useState(false);
  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<AudioRenderer | null>(null);
  const speechRef = useRef<SpeechBridge | null>(null);

  useEffect(() => () => void audioRef.current?.close(), []);

  async function ready() {
    const audio = (audioRef.current ??= new AudioRenderer());
    await audio.start();
    const speech = (speechRef.current ??= new SpeechBridge({ mode: "voice", politeRegion: politeRef.current, assertiveRegion: assertiveRef.current }));
    return { audio, speech };
  }

  function sound(s: Surface, i: number, j: number) {
    const t = s.tone(i, j, sonifyFor(loadSoundProfile()));
    audioRef.current?.setTone({ active: t.active, hz: t.hz, pan: t.pan, gain: 0.8, timbre: "sine", clipped: false });
  }

  async function start(text = expr) {
    const r = buildSurface({ expr: text });
    if (!r.ok) {
      setError(r.error);
      setSurface(null);
      return;
    }
    setError("");
    const s = r.surface;
    const mid = Math.floor(s.n / 2);
    setSurface(s);
    setCell({ i: mid, j: mid });
    setActive(true);
    const { speech } = await ready();
    sound(s, mid, mid);
    speech.say({ text: `${s.describe()} You are in the middle. ${KEYS}`, priority: "polite" });
    requestAnimationFrame(() => stageRef.current?.focus());
  }

  function stop() {
    audioRef.current?.silence();
    setActive(false);
  }

  async function sweep(kind: "row" | "column") {
    if (!surface) return;
    const audio = audioRef.current;
    if (!audio) return;
    const profile = loadSoundProfile();
    const cfg = sonifyFor(profile);
    const tones = kind === "row" ? surface.rowTones(cell.j, cfg) : surface.columnTones(cell.i, cfg);
    audio.silence();
    await audio.playPath(tones, sweepSeconds(2, profile));
    sound(surface, cell.i, cell.j);
  }

  function say(text: string, priority: "polite" | "assertive" = "assertive") {
    speechRef.current?.say({ text, priority });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const s = surface;
    if (!s) return;
    if (!active) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      setActive(true);
      void ready().then(() => sound(s, cell.i, cell.j));
      say(`Started again. ${s.describePoint(cell.i, cell.j)}`);
      return;
    }
    const move: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const k = e.key;
    let next = cell;
    if (move[k]) {
      const [di, dj] = move[k]!;
      const i = cell.i + di;
      const j = cell.j + dj;
      if (i < 0 || j < 0 || i >= s.n || j >= s.n) {
        e.preventDefault();
        say("Edge of the surface.");
        return;
      }
      next = { i, j };
    } else if (k === "Enter") say(s.describePoint(cell.i, cell.j));
    else if (k === "r" || k === "R") void sweep("row");
    else if (k === "c" || k === "C") void sweep("column");
    else if (k === "d" || k === "D") say(s.describe(), "polite");
    else if (k === "h" || k === "H") {
      next = { i: s.highest.i, j: s.highest.j };
      say(`Highest point. ${s.describePoint(next.i, next.j)}`);
    } else if (k === "l" || k === "L") {
      next = { i: s.lowest.i, j: s.lowest.j };
      say(`Lowest point. ${s.describePoint(next.i, next.j)}`);
    } else if (k === "Escape") {
      e.preventDefault();
      stop();
      say("Stopped.");
      return;
    } else if (k === "?") say(KEYS, "polite");
    else return;
    e.preventDefault();
    if (next !== cell) {
      setCell(next);
      sound(s, next.i, next.j);
    }
  }

  const p = surface?.point(cell.i, cell.j);

  return (
    <main>
      <h1>Hear a 3D surface</h1>
      <p>
        A surface z = f(x, y) is a landscape. Walk it with the arrow keys: left and right change x, up and down change y, and the height is the pitch. High notes are high ground.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <label htmlFor="surface-expr">z =</label> <input id="surface-expr" value={expr} onChange={(e) => setExpr(e.target.value)} spellCheck={false} />{" "}
        <button type="submit">Explore this surface</button>
      </form>
      <p>
        Or try{" "}
        {SURFACE_PRESETS.map((s, k) => (
          <span key={s.id}>
            {k > 0 ? ", " : ""}
            <button
              type="button"
              onClick={() => {
                setExpr(s.expr);
                void start(s.expr);
              }}
            >
              {s.label}
            </button>
          </span>
        ))}
        .
      </p>
      {error && <p role="alert">{error}</p>}
      {surface && (
        <>
          <div
            ref={stageRef}
            role="application"
            aria-roledescription="surface explorer"
            aria-label={`Surface z = ${surface.expr}. ${KEYS}`}
            tabIndex={0}
            onKeyDown={onKeyDown}
            style={{ outline: "2px solid currentColor", padding: "1rem", margin: "1rem 0" }}
          >
            {active ? (p ? `x ${p.x.toFixed(2)}, y ${p.y.toFixed(2)}, z ${p.z.toFixed(2)}` : "Not defined here") : "Stopped. Press Enter here to start again."}
          </div>
          <p>
            <button type="button" onClick={() => void sweep("row")}>Play this row</button> <button type="button" onClick={() => void sweep("column")}>Play this column</button>{" "}
            <button type="button" onClick={() => say(surface.describe(), "polite")}>Describe</button>
          </p>
          <p>{KEYS}</p>
        </>
      )}
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />
    </main>
  );
}
