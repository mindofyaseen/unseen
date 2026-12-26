"use client";

import { useEffect } from "react";
import { AudioRenderer, pathTones } from "@unseen/engine";
import { stage } from "@/components/stage/store";
import { homeClock } from "@/scenes/film/coda";
import {
  cuesPassed,
  filmListener,
  noteAt,
  rootsCrossed,
  type FilmCue,
} from "@/scenes/film/cues";
import { curveY, filmDoc } from "@/scenes/film/director";

/** How long a note sounds after the scroll that asked for it. */
const NOTE_MS = 180;
/** A note on its own: the point's call and the one that says Sound is on. */
const CALL_MS = 420;
const LOUD = 0.8;

/**
 * With Sound on, the film is heard as you scroll (PLAN 5b, "The film with Sound on"): the running note of
 * the point, the light and the hand, and one sound for everything else that happens. It plays only what
 * the page passes going forward, so it is silent whenever the film rests, goes back or jumps, and while
 * the demo plays. The audio starts inside the switch's click, so the browser allows it.
 */
export function FilmSound() {
  useEffect(() => {
    const doc = filmDoc();
    const listener = filmListener();
    let audio: AudioRenderer | null = null;
    let cues: readonly FilmCue[] = [];
    let on = false;
    let hush = 0;

    const note = (x: number, gain: number, ms: number) => {
      const tone = pathTones([[x, curveY(x)]], doc.space)[0];
      if (tone)
        audio?.setTone({
          hz: tone.hz,
          pan: tone.pan,
          gain,
          active: true,
          timbre: "sine",
          clipped: false,
        });
      clearTimeout(hush);
      hush = window.setTimeout(() => audio?.silence(), ms);
    };

    const switchOn = async (x: number) => {
      audio ??= new AudioRenderer({ style: "precise" });
      await audio.start();
      note(x, LOUD, CALL_MS);
      if (cues.length) return;
      // The list needs the diagrams themselves: it comes only when somebody listens. Where it cannot come
      // (no connection), the running note is still heard.
      const list = await Promise.all([
        import("@/scenes/film/score"),
        import("@/scenes/film/anchors"),
      ]).catch(() => null);
      if (list) cues = list[0].filmCues(list[1].filmAnchors());
    };

    const off = stage.subscribe((s) => {
      const p = s.film;
      if (!s.soundOn || p === null || s.playing) {
        if (on && !s.playing) audio?.silence();
        on &&= s.soundOn;
        listener.forget();
        return;
      }
      const heard = listener.step(homeClock(p, s.coda), performance.now());
      if (!on) {
        on = true;
        void switchOn(noteAt(p, s.playX)?.x ?? 0);
        return;
      }
      if (!heard) return;
      const [from, to] = heard;
      const [before, now] = [noteAt(from, s.playX), noteAt(to, s.playX)];
      if (now && before && Math.abs(now.x - before.x) > 1e-4) {
        note(now.x, now.gain, NOTE_MS);
        for (const root of rootsCrossed(before.x, now.x))
          audio?.play("root", root / 3);
      }
      // One thing at a time: of what a fast scroll passes at once, the last.
      const cue = cuesPassed(cues, from, to).at(-1);
      if (cue?.sound === "note") note(0, LOUD, CALL_MS);
      else if (cue) audio?.play(cue.sound, cue.pan);
    });

    // A chapter link takes the page there by itself: nothing is heard on the way.
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (link instanceof HTMLAnchorElement && link.hash)
        listener.travel(performance.now());
    };
    addEventListener("click", onClick, true);

    return () => {
      off();
      removeEventListener("click", onClick, true);
      clearTimeout(hush);
      void audio?.close();
    };
  }, []);

  return null;
}
