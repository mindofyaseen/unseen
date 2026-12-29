"use client";

import Link from "next/link";
import { speakStream } from "@/core/v2/reader";
import { addStep, emptyScratchpad, type ScratchpadState } from "@/core/v2/scratchpad";
import { ReaderClient } from "../v2/reader/ReaderClient";
import { sampleStream } from "../v2/reader/sample";
import { ScratchpadPanel } from "../v2/scratchpad/ScratchpadPanel";
import { checkAllText, useScratchpad } from "../v2/scratchpad/useScratchpad";
import s from "../v2/lab/v2.module.css";
import { LIGHTS_OUT_SUMMARY, MATH_STEPS, REAL_LINES, REAL_LINKS, SCRATCHPAD_KEY } from "./steps";

/** Every stop can speak a few lines aloud; the page also shows them. */
export interface StopProps {
  speak: (lines: readonly string[]) => void;
}

function DoItForMe({ onClick }: { onClick: () => void }) {
  return (
    <div className={s.row}>
      <button type="button" onClick={onClick}>Do it for me</button>
    </div>
  );
}

/** Stop 1: what Lights Out is, a way in and a spoken summary. */
export function LightsOutStop({ speak }: StopProps) {
  return (
    <>
      <p>
        Lights Out puts you in a blind student&apos;s place. The screen goes dark and you finish one short task by ear and keyboard,
        with no picture to lean on. It is the quickest way to feel what the rest of this path is for.
      </p>
      <p className={s.row}>
        <Link href="/v2/lights-out">Try Lights Out, two minutes</Link>
      </p>
      <DoItForMe onClick={() => speak(LIGHTS_OUT_SUMMARY)} />
    </>
  );
}

/** Stop 2: the real document reader, with the built in sample one press away. */
export function ReaderStop({ speak }: StopProps) {
  const firstTwo = () => speakStream(sampleStream()).lines.slice(0, 2).map((l) => l.text);
  return (
    <>
      <p>
        The reader turns a page into speech one sentence at a time. Press Open the sample document below, then Play. At the graph,
        a guide walks you through the curve by sound.
      </p>
      <DoItForMe onClick={() => speak(firstTwo())} />
      <div data-demo-keys>
        <ReaderClient embedded />
      </div>
    </>
  );
}

/** The three demo steps as a saved state, so the spoken check matches what the panel shows. */
function demoSteps(): ScratchpadState {
  return MATH_STEPS.reduce((st, text) => {
    const r = addStep(st, text);
    return r.ok ? r.state : st;
  }, emptyScratchpad());
}

/** Stop 3: the scratchpad, where each step is checked against the one before it. */
export function MathStop({ speak }: StopProps) {
  const pad = useScratchpad(SCRATCHPAD_KEY);
  const doIt = () => {
    if (pad.state.steps.length) pad.clear();
    for (const text of MATH_STEPS) pad.add(text);
    speak([`Added ${MATH_STEPS.join(", then ")}.`, checkAllText(demoSteps())]);
  };
  return (
    <>
      <p>
        A blind student solves an equation one line at a time. Each new line is checked against the line before it, so a slip is
        caught at once and can be heard, not only seen.
      </p>
      <DoItForMe onClick={doIt} />
      <div data-demo-keys>
        <ScratchpadPanel storageKey={SCRATCHPAD_KEY} compact />
      </div>
    </>
  );
}

/** Stop 6: what is real today, said plainly. */
export function RealStop() {
  return (
    <>
      <ul aria-label="What is real">
        {REAL_LINES.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <ul aria-label="Go further">
        {REAL_LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href}>{l.label}</Link>
          </li>
        ))}
      </ul>
    </>
  );
}
