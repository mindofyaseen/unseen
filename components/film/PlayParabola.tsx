"use client";

import { useEffect, useRef, useState } from "react";
import { AudioRenderer, SpeechBridge, pathTones } from "@unseen/engine";
import { stage } from "@/components/stage/store";
import { Icon } from "@/components/ui/Icon";
import { reducedMotion } from "@/components/ui/motion";
import { FILM_X, curveY, filmDoc } from "@/scenes/film/director";

const SECONDS = FILM_X[1] - FILM_X[0];
const SUMMARY = "The lowest point was (0, −4). It is called the vertex.";
/**
 * After the sound: the scroll takes the point from where it was left down to the lowest place. Where the
 * film stands still (no motion wanted, no 3D) the figure shows that place already, so its name is said.
 */
const next = () =>
  document.documentElement.dataset.stage === "still"
    ? "Lowest point: (0, −4), the vertex"
    : "Now scroll down to its lowest point";

/** The graph needs this share of the screen's height to be seen playing; if it has less, it is given more. */
const ENOUGH = 0.4;
const ROOM = 0.56;
/** How long the page takes to bring it into view, in milliseconds. The sound waits for it. */
const MOVE_MS = 480;

/**
 * On a phone the graph can stand below the fold when Play is pressed. Then the page moves up until most
 * of the screen is the graph's, but never so far that the button, which is now Stop, leaves the top.
 * Says whether it had to move.
 */
function bringIntoView(button: HTMLElement): boolean {
  const plots = [
    ...(button.closest("section")?.querySelectorAll("[data-plot]") ?? []),
  ].map((el) => el.getBoundingClientRect());
  const plot = plots.find((r) => r.height > 0);
  if (!plot || innerHeight - plot.top >= ENOUGH * innerHeight) return false;
  const up = Math.min(
    plot.top - (1 - ROOM) * innerHeight,
    button.getBoundingClientRect().top - 12,
  );
  if (up < 24) return false;
  scrollBy({ top: up, behavior: reducedMotion() ? "instant" : "smooth" });
  return true;
}

const reading = (x: number) =>
  `x ${x.toFixed(1)}   y ${curveY(x).toFixed(1)}`.replace(/-/g, "−");

/**
 * The real 6 second demo: one x unit per second from (−3, 5) to (3, 5). The sound comes from the
 * engine; the orange point follows the sound, never the other way round. Works at any scroll position.
 * One line under the button says what matters now: the length, then x and y while it sounds, then how
 * to go on. It is drawn for the eye; the ear has the sound itself and the summary after it.
 */
export function PlayParabola() {
  const [playing, setPlaying] = useState(false);
  const audio = useRef<AudioRenderer | null>(null);
  const raf = useRef(0);
  const live = useRef<HTMLParagraphElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const note = useRef<HTMLParagraphElement>(null);
  const barNote = useRef<HTMLSpanElement>(null);
  // Whether the Play button is on screen: if not, a playing bar keeps Stop in reach (PLAN 5b).
  const [buttonVisible, setButtonVisible] = useState(true);

  useEffect(() => {
    const el = button.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) =>
      setButtonVisible(!!entry?.isIntersecting),
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      stage.set({ playing: false, playX: null });
      void audio.current?.close();
    },
    [],
  );

  const say = (text: string) => {
    if (note.current) note.current.textContent = text;
    if (barNote.current) barNote.current.textContent = text;
  };

  /** The sound ends; the point stays where the sound was. */
  const stop = () => {
    cancelAnimationFrame(raf.current);
    audio.current?.silence();
    stage.set({ playing: false, pulseStart: performance.now() });
    setPlaying(false);
  };

  const play = async () => {
    if (playing) return stop();
    cancelAnimationFrame(raf.current);
    const doc = filmDoc();
    audio.current ??= new AudioRenderer({ style: "precise" });
    await audio.current.start();
    setPlaying(true);
    stage.set({ playing: true, playX: FILM_X[0], playHeard: FILM_X[0] });
    const moves = button.current && bringIntoView(button.current);
    const start = performance.now() + (moves ? MOVE_MS : 0);
    let lastX = FILM_X[0];
    const step = () => {
      const seconds = (performance.now() - start) / 1000;
      if (seconds < 0) {
        raf.current = requestAnimationFrame(step);
        return;
      }
      const x = Math.min(FILM_X[1], FILM_X[0] + seconds);
      const tone = pathTones([[x, curveY(x)]], doc.space)[0];
      if (tone)
        audio.current?.setTone({
          hz: tone.hz,
          pan: tone.pan,
          gain: 1,
          active: true,
          timbre: "sine",
          clipped: false,
        });
      for (const root of [-2, 2])
        if (lastX < root && x >= root) audio.current?.play("root", root / 3);
      lastX = x;
      stage.set({ playX: x, playHeard: x });
      say(reading(x));
      if (x < FILM_X[1]) {
        raf.current = requestAnimationFrame(step);
        return;
      }
      stop();
      say(next());
      new SpeechBridge({
        mode: "screen-reader",
        politeRegion: live.current,
      }).say({ text: SUMMARY, priority: "polite" });
    };
    raf.current = requestAnimationFrame(step);
  };

  return (
    <div className="play">
      <button
        ref={button}
        type="button"
        className="btn btn-primary play-btn"
        onClick={() => void play()}
        aria-describedby="play-length"
      >
        <Icon name={playing ? "stop" : "play"} />
        {playing ? "Stop" : "Hear this graph"}
      </button>
      <span id="play-length" className="sr-only">
        {SECONDS} seconds
      </span>
      <p ref={note} className="mono play-note" aria-hidden="true">
        {SECONDS} seconds of sound
      </p>
      <p ref={live} className="sr-only" aria-live="polite" />
      {playing && !buttonVisible && (
        <div
          className="playing-bar"
          role="group"
          aria-label="Playing the graph"
        >
          <span className="playing-dot" aria-hidden="true" />
          <span className="playing-title">Playing the graph</span>
          <span
            ref={barNote}
            className="mono playing-reading"
            aria-hidden="true"
          />
          <button
            type="button"
            className="btn btn-primary playing-stop"
            onClick={stop}
          >
            <Icon name="stop" />
            Stop
          </button>
        </div>
      )}
    </div>
  );
}
