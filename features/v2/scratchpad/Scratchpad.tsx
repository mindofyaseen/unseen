"use client";

import { SCRATCHPAD_KEYS } from "@/core/v2/scratchpad";
import s from "../lab/v2.module.css";
import { ScratchpadPanel } from "./ScratchpadPanel";

/** The math scratchpad page (Unseen 2.0): the panel, plus the keys explained in plain words. */
export function Scratchpad() {
  const k = SCRATCHPAD_KEYS;
  return (
    <main id="main" className={s.page}>
      <h1>Math scratchpad</h1>
      <p>
        Write your working one step at a time, by typing or by dictating. After each new step you hear if it follows from
        the one before it. Your steps stay on this device, so they are still here when you come back.
      </p>
      <ScratchpadPanel />
      <section aria-labelledby="pad-keys" className={s.panel}>
        <h2 id="pad-keys">Keys</h2>
        <ul className={s.keys}>
          <li>{k.recall[0]} to {k.recall[8]}: {k.names.recall.toLowerCase()}. They work everywhere on this page, also in the step field.</li>
          <li>{k.readAll}: {k.names.readAll.toLowerCase()}, a few steps at a time.</li>
          <li>{k.undo}: {k.names.undo.toLowerCase()}, when focus is not in a text field.</li>
          <li>{k.redo.join(" or ")}: {k.names.redo.toLowerCase()}, when focus is not in a text field.</li>
          <li>Enter in the New step field adds the step.</li>
        </ul>
        <p>Inside a text field, Ctrl+Z and Ctrl+Y undo and redo your typing as usual. Press Tab to leave the field first.</p>
      </section>
    </main>
  );
}
