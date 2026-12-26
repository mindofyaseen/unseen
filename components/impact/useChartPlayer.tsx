"use client";

import { useEffect, useRef, useState } from "react";
import { AudioRenderer } from "@unseen/engine";
import {
  onMicStarting,
  onStopAllAudio,
  stopAllAudio,
} from "@/components/lab/audioBus";
import { useSpeaker } from "@/components/learn/useSpeaker";
import type { Series } from "./chart";
import { ChartPlayer, type Hearing } from "./player";

const NOTE_MS = 320;

/**
 * The page's one chart player, with the page's voice and sounds. A chart replaces every other sound
 * of the site; Stop all sound and a microphone end it. `regions` must be on the page from the start,
 * so the first line is heard.
 */
export function useChartPlayer() {
  const { regions, tell, say } = useSpeaker();
  const [hearing, setHearing] = useState<Hearing | null>(null);
  const player = useRef<ChartPlayer | null>(null);

  useEffect(() => {
    const audio = new AudioRenderer();
    const chart = new ChartPlayer({
      start: () => audio.start(),
      tell,
      say,
      hush: () => {
        if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
      },
      note: ({ hz, pan }) =>
        audio.setTone({
          active: true,
          hz,
          pan,
          gain: 0.7,
          timbre: "sine",
          clipped: false,
        }),
      gap: () => {
        audio.silence();
        audio.play("off-chart");
      },
      silence: () => audio.silence(),
      wait: () => new Promise((done) => setTimeout(done, NOTE_MS)),
      show: setHearing,
    });
    player.current = chart;
    const quiet = () => chart.stop("quietly");
    const offs = [onStopAllAudio(quiet), onMicStarting(quiet)];
    return () => {
      offs.forEach((off) => off());
      quiet();
      void audio.close();
    };
  }, [tell, say]);

  return {
    regions,
    hearing,
    hear: (chart: string, series: Series) => {
      stopAllAudio();
      void player.current?.hear(chart, series);
    },
    stop: () => player.current?.stop(),
  };
}
