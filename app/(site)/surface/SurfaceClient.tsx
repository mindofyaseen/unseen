"use client";

import { focusSoon } from "@/components/ui/focus";
import { PAGES } from "@/components/page/pages";
import { SURFACE_KEYS, spokenKeys } from "@/components/access/keys";
import { useVoiceActions } from "@/components/speak/actions";
import { useEffect, useRef, useState } from "react";
import {
  AudioRenderer,
  SURFACE_PRESETS,
  buildSurface,
  sonifyFor,
  sweepSeconds,
  type Surface,
} from "@unseen/engine";
import { Figure } from "@/components/lab/Figure";
import { num, spokenTitle } from "@/components/lab/format";
import { onStopAllAudio } from "@/components/lab/audioBus";
import { KeyField } from "@/components/lab/KeyField";
import { useSpeaker } from "@/components/learn/useSpeaker";
import { loadSoundProfile } from "@/components/settings/sound";
import { SurfaceFigure } from "@/components/surface/SurfaceFigure";
import { Icon } from "@/components/ui/Icon";
import { MathText } from "@/components/ui/MathText";
import { sliceDoc, type Slice } from "@/scenes/surface/grid";
import s from "@/components/page/paper.module.css";
import f from "@/components/surface/surface.module.css";

const KEYS = spokenKeys(SURFACE_KEYS);
const FIRST = SURFACE_PRESETS[0]!;
/** Short names for the preset buttons; the engine's longer words are said in the description. */
const SHORT: Record<string, string> = {
  bowl: "Bowl",
  dome: "Dome",
  saddle: "Saddle",
  waves: "Waves",
  plane: "Tilted plane",
  hills: "Two hills",
};
const build = (expr: string) => buildSurface({ expr });
const firstSurface = (() => {
  const r = build(FIRST.expr);
  return r.ok ? r.surface : null;
})();
const mid = (sf: Surface): [number, number] => [
  Math.floor(sf.n / 2),
  Math.floor(sf.n / 2),
];

/**
 * 3D surfaces (design plan, "08 3D surfaces"; ADR-036). "What lies uphill from here?" Presets and a
 * z = expression share one preview; Explore this surface starts listening. The reading sits above the
 * direction pad, Where am I beside Uphill, then the row and column sounds, Describe, Highest, Lowest,
 * Stop and Keys help. Playing a row strengthens it on the surface and draws its flat slice below, the
 * point moving on both as the sound plays. Pitch is height; x is left and right in the ears.
 */
export function SurfaceClient() {
  const { regions, say } = useSpeaker();
  const [expr, setExpr] = useState(FIRST.expr);
  const [surface, setSurface] = useState<Surface | null>(firstSurface);
  const [shownExpr, setShownExpr] = useState(FIRST.expr);
  const [error, setError] = useState<string | null>(null);
  const [cell, setCell] = useState<[number, number]>(() =>
    firstSurface ? mid(firstSurface) : [0, 0],
  );
  const [active, setActive] = useState(false);
  const [slice, setSlice] = useState<Slice | null>(null);
  const [playing, setPlaying] = useState<[number, number] | null>(null);
  const [reveal, setReveal] = useState(true);
  const audio = useRef<AudioRenderer | null>(null);
  const app = useRef<HTMLDivElement>(null);
  const startBtn = useRef<HTMLButtonElement>(null);
  const sweep = useRef(0);

  // The arrival reveal plays once; exploring cancels it at once.
  useEffect(() => {
    const t = setTimeout(() => setReveal(false), 1100);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => onStopAllAudio(() => stop(false)));
  useEffect(() => () => void audio.current?.close(), []);

  const tone = (sf: Surface, at: [number, number]) => {
    const t = sf.tone(at[0], at[1], sonifyFor(loadSoundProfile()));
    audio.current?.setTone({
      active: t.active,
      hz: t.hz,
      pan: t.pan,
      gain: 0.8,
      timbre: "sine",
      clipped: false,
    });
  };

  /** A preset or an expression: the preview changes; a bad expression keeps the last good surface. */
  function preview(text: string): Surface | null {
    const r = build(text);
    if (!r.ok) {
      setError(r.error);
      return null;
    }
    setError(null);
    setSurface(r.surface);
    setShownExpr(text);
    setSlice(null);
    setCell(mid(r.surface));
    return r.surface;
  }

  async function explore() {
    const sf = preview(expr);
    if (!sf) {
      document.getElementById("surface-expr")?.focus();
      return;
    }
    setReveal(false);
    setActive(true);
    audio.current ??= new AudioRenderer();
    await audio.current.start().catch(() => undefined);
    const at = mid(sf);
    tone(sf, at);
    say(`${sf.describe()} You are in the middle. ${KEYS}`);
    focusSoon(() => app.current);
  }

  function stop(announce = true) {
    sweep.current++;
    audio.current?.silence();
    setPlaying(null);
    setActive(false);
    if (!announce) return;
    // The field and the Stop button leave with the round: the focus goes back to where it began.
    say("Stopped.");
    focusSoon(() => startBtn.current);
  }

  function go(next: [number, number], words?: string) {
    if (!surface) return;
    if (
      next[0] < 0 ||
      next[1] < 0 ||
      next[0] >= surface.n ||
      next[1] >= surface.n
    )
      return say("Edge of the surface.", "assertive");
    setCell(next);
    if (active) tone(surface, next);
    if (words) say(words, "assertive");
  }

  /** Play a row or a column; the point follows the sound on both views, then returns. */
  async function play(kind: Slice["kind"]) {
    if (!surface || !audio.current) return;
    const index = kind === "row" ? cell[1] : cell[0];
    const run = ++sweep.current;
    setSlice({ kind, index });
    const profile = loadSoundProfile();
    const seconds = sweepSeconds(2, profile);
    const tones =
      kind === "row"
        ? surface.rowTones(index, sonifyFor(profile))
        : surface.columnTones(index, sonifyFor(profile));
    audio.current.silence();
    const t0 = performance.now();
    const follow = () => {
      if (sweep.current !== run) return;
      const k = Math.min(1, (performance.now() - t0) / (seconds * 1000));
      const b = Math.round(k * (surface.n - 1));
      setPlaying(kind === "row" ? [b, index] : [index, b]);
      if (k < 1) requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
    await audio.current.playPath(tones, seconds);
    if (sweep.current !== run) return;
    setPlaying(null);
    tone(surface, cell);
  }

  const here = surface?.point(...(playing ?? cell)) ?? null;
  const onKey = (e: React.KeyboardEvent) => {
    if (!surface) return;
    const move: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    };
    const k = e.key;
    if (move[k]) go([cell[0] + move[k]![0], cell[1] + move[k]![1]]);
    else if (k === "Enter")
      say(
        `${surface.describePoint(cell[0], cell[1])} ${surface.uphill(cell[0], cell[1])}`,
        "assertive",
      );
    else if (k === "r" || k === "R") void play("row");
    else if (k === "c" || k === "C") void play("column");
    else if (k === "d" || k === "D") say(surface.describe());
    else if (k === "h" || k === "H")
      go(
        [surface.highest.i, surface.highest.j],
        `Highest sampled point. ${surface.describePoint(surface.highest.i, surface.highest.j)}`,
      );
    else if (k === "l" || k === "L")
      go(
        [surface.lowest.i, surface.lowest.j],
        `Lowest sampled point. ${surface.describePoint(surface.lowest.i, surface.lowest.j)}`,
      );
    else if (k === "Escape") stop();
    else if (k === "?") say(KEYS);
    else return;
    e.preventDefault();
  };

  // By voice: the same moves as the pad.
  useVoiceActions((a) => {
    if (a.kind === "start" && !active) void explore();
    else if (a.kind === "stop" && active) stop();
    else if (a.kind === "command" && surface && a.command.type === "move")
      go([cell[0] + (a.command.dx ?? 0), cell[1] + (a.command.dy ?? 0)]);
    else if (a.kind === "command" && surface && a.command.type === "whereAmI")
      say(surface.describePoint(cell[0], cell[1]));
    else if (a.kind === "command" && surface && a.command.type === "describe")
      say(surface.describe());
    else return false;
    return true;
  });

  const along =
    slice && surface ? (slice.kind === "row" ? surface.xs : surface.ys) : null;
  const slicePoint =
    slice && surface && along
      ? (() => {
          const at = playing ?? cell;
          const onIt =
            slice.kind === "row"
              ? at[1] === slice.index
              : at[0] === slice.index;
          const p = surface.point(at[0], at[1]);
          return onIt && p
            ? ([slice.kind === "row" ? p.x : p.y, p.z] as [number, number])
            : null;
        })()
      : null;

  return (
    <main id="main" className={s.main}>
      {regions}
      <p className={s.eyebrow}>{PAGES.explore.title}</p>
      <h1 className={s.title}>{PAGES.surface.title}</h1>
      <p className={s.lede}>
        A surface is like a landscape with hills and valleys. Walk over it by
        sound: a higher place has a higher sound.
      </p>

      <section className={s.section} aria-labelledby="define-h">
        <h2 id="define-h" className="sr-only">
          Choose a surface
        </h2>
        <div className={s.row} role="group" aria-label="Surface presets">
          {SURFACE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="btn btn-secondary"
              aria-pressed={shownExpr === p.expr}
              onClick={() => {
                setExpr(p.expr);
                preview(p.expr);
                if (active) stop(false);
              }}
            >
              {SHORT[p.id] ?? p.label}
            </button>
          ))}
        </div>
        <label className={s.field}>
          z =
          <input
            id="surface-expr"
            className="mono"
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "surface-err" : undefined}
          />
          {error && (
            <span id="surface-err" className={f.error}>
              {error}
            </span>
          )}
        </label>
        <p className={s.row}>
          <button
            ref={startBtn}
            type="button"
            className="btn btn-primary"
            onClick={() => void explore()}
          >
            <Icon name="play" />
            Explore this surface
          </button>
          {active && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => stop()}
            >
              <Icon name="stop" />
              Stop
            </button>
          )}
        </p>
      </section>

      {surface && (
        <section className={f.work} aria-labelledby="surface-h">
          <div className={f.picture}>
            <h2 id="surface-h" className={s.h3}>
              {error && "Previous surface: "}
              <MathText text={`z = ${shownExpr}`} />
            </h2>
            <SurfaceFigure
              surface={surface}
              cell={playing ?? cell}
              slice={slice}
              reveal={reveal}
            />
            <p className={s.muted}>{surface.describe()}</p>
          </div>

          <div className={f.controls}>
            <p className={`${f.reading} mono`} aria-live="off">
              {here ? (
                <>
                  <span>x {num(here.x)}</span>
                  <span>y {num(here.y)}</span>
                  <span>z {num(here.z)}</span>
                </>
              ) : (
                <span>No value here</span>
              )}
            </p>
            <div className={f.pad} role="group" aria-label="Move">
              <button
                type="button"
                className="btn btn-secondary"
                data-dir="back"
                onClick={() => go([cell[0], cell[1] + 1])}
              >
                Back (y up)
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                data-dir="left"
                onClick={() => go([cell[0] - 1, cell[1]])}
              >
                Left
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                data-dir="right"
                onClick={() => go([cell[0] + 1, cell[1]])}
              >
                Right
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                data-dir="front"
                onClick={() => go([cell[0], cell[1] - 1])}
              >
                Front (y down)
              </button>
            </div>
            <p className={s.row}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  say(surface.describePoint(cell[0], cell[1]), "assertive")
                }
              >
                Where am I
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  say(surface.uphill(cell[0], cell[1]), "assertive")
                }
              >
                Uphill
              </button>
            </p>
            <p className={s.row}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!active}
                onClick={() => void play("row")}
              >
                Play this row
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!active}
                onClick={() => void play("column")}
              >
                Play this column
              </button>
            </p>
            {!active && (
              <p className={s.muted}>
                Explore this surface first to hear rows and columns.
              </p>
            )}
            <p className={s.row}>
              <button
                type="button"
                className="btn-link"
                onClick={() => say(surface.describe())}
              >
                Describe
              </button>
              <button
                type="button"
                className="btn-link"
                onClick={() =>
                  go(
                    [surface.highest.i, surface.highest.j],
                    `Highest sampled point. ${surface.describePoint(surface.highest.i, surface.highest.j)}`,
                  )
                }
              >
                Highest
              </button>
              <button
                type="button"
                className="btn-link"
                onClick={() =>
                  go(
                    [surface.lowest.i, surface.lowest.j],
                    `Lowest sampled point. ${surface.describePoint(surface.lowest.i, surface.lowest.j)}`,
                  )
                }
              >
                Lowest
              </button>
              <button
                type="button"
                className="btn-link"
                onClick={() => say(KEYS)}
              >
                Keys help
              </button>
            </p>
            <p className={s.muted}>
              Highest and Lowest are the highest and lowest of the {surface.n}{" "}
              by {surface.n} points sampled here, not a proof about the whole
              surface.
            </p>
            {active && (
              <KeyField
                ref={app}
                about="surface explorer"
                label={`Surface ${spokenTitle(`z = ${shownExpr}`)}. ${KEYS}`}
                onKeyDown={onKey}
              />
            )}
          </div>

          {slice && (
            <div className={f.slice}>
              <h2 className={s.h3}>
                {slice.kind === "row"
                  ? `This row: y = ${num(surface.ys[slice.index]!)}`
                  : `This column: x = ${num(surface.xs[slice.index]!)}`}
              </h2>
              <p className={s.muted}>
                The flat slice under the surface: height z along{" "}
                {slice.kind === "row" ? "x" : "y"}, read like any curve in
                Explore.
              </p>
              <Figure doc={sliceDoc(surface, slice)} point={slicePoint} />
            </div>
          )}
        </section>
      )}
    </main>
  );
}
