import { URDU_TERMS } from "@unseen/curriculum";
import { V2_URDU_FIXED, announceLayer, layerHint } from "@/core/v2/layers/layers";
import { compileScene } from "@/core/v2/sceneGraph";
import { moleculeDoc } from "@/core/v2/chemistry/molecules";
import { presetById } from "@unseen/engine";
import { ASSISTANT_HELP_URDU, LANGUAGE_PACKS, URDU_PAGE_NAMES, URDU_REPLIES, URDU_VOICE_TABLES, VOICE_HELP_URDU } from "@unseen/engine";

/**
 * The Urdu review sheet (Unseen 2.0, item 5.4). Every fixed Urdu sentence, word and search term in
 * the app, one per row, for a native speaker who teaches in Urdu to check. The reviewer fills the
 * last three columns. Nothing here is translated by a model: these are the tables the app speaks.
 *
 * Write it with: UNSEEN_URDU_SHEET=docs/urdu-review-sheet.csv npx vitest run tools/urdu
 */

export interface SheetRow {
  /** Which table the row comes from. */
  area: string;
  /** Its key in that table. */
  key: string;
  /** What it means, in English. Placeholders such as {1} are filled in by the app. */
  english: string;
  urdu: string;
}

export const COLUMNS = ["area", "key", "english", "urdu", "correct (yes/no)", "better Urdu", "notes"] as const;

/** A sentence template of the language pack with {1}, {2} where the app puts numbers or names. */
function template(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value !== "function") return "";
  const fn = value as (...args: string[]) => string;
  return fn(...Array.from({ length: Math.max(fn.length, 1) }, (_, i) => (i === 2 && fn.length === 4 ? "on" : `{${i + 1}}`)));
}

export function urduSheet(tutorLines: Readonly<Record<string, string>> = {}): SheetRow[] {
  const rows: SheetRow[] = [];
  const pack = LANGUAGE_PACKS.ur;
  for (const [key, value] of Object.entries(pack.s)) rows.push({ area: "spoken positions and modes", key, english: key, urdu: template(value) });
  for (const [en, ur] of pack.phrases) rows.push({ area: "math phrases", key: en, english: en, urdu: ur });
  for (const [en, ur] of Object.entries(pack.words)) rows.push({ area: "math words", key: en, english: en, urdu: ur });
  for (const [en, ur] of Object.entries(URDU_REPLIES)) rows.push({ area: "assistant and voice replies", key: en, english: en, urdu: ur });
  for (const [label, ur] of Object.entries(URDU_PAGE_NAMES)) rows.push({ area: "page names", key: label, english: label, urdu: ur });
  rows.push({ area: "help", key: "assistant help", english: "the assistant's help text", urdu: ASSISTANT_HELP_URDU });
  rows.push({ area: "help", key: "voice help", english: "the voice control help text", urdu: VOICE_HELP_URDU });
  for (const [phrases, en] of URDU_VOICE_TABLES.urdu) rows.push({ area: "voice commands (Urdu script)", key: en, english: en, urdu: phrases.join(" | ") });
  for (const [phrases, en] of URDU_VOICE_TABLES.urduPages) rows.push({ area: "voice page names (Urdu script)", key: en, english: en, urdu: phrases.join(" | ") });
  for (const [phrases, en] of URDU_VOICE_TABLES.roman) rows.push({ area: "voice commands (Roman Urdu)", key: en, english: en, urdu: phrases.join(" | ") });
  for (const [roman, en] of URDU_VOICE_TABLES.romanPages) rows.push({ area: "voice page names (Roman Urdu)", key: en, english: en, urdu: roman });
  for (const [ur, en] of URDU_TERMS) rows.push({ area: "topic search terms", key: en, english: en, urdu: ur });
  for (const [key, ur] of Object.entries(tutorLines)) rows.push({ area: "tutor fixed lines", key, english: key, urdu: ur });
  // Unseen 2.0 Lab: the layer words and hints, said for a parabola and a molecule.
  const parabola = presetById("fixture-parabola");
  const water = moleculeDoc("chem-water");
  for (const [name, doc] of [["parabola", parabola?.doc], ["water molecule", water]] as const) {
    if (!doc) continue;
    const scene = compileScene(doc);
    for (const layer of [1, 2, 3] as const) {
      rows.push({ area: "v2 lab layers", key: `${name}, layer ${layer}`, english: announceLayer(scene, layer), urdu: announceLayer(scene, layer, "ur") });
      const hint = layerHint(scene, layer);
      if (hint) rows.push({ area: "v2 lab hints", key: `${name}, layer ${layer}`, english: hint, urdu: layerHint(scene, layer, "ur") });
    }
  }
  for (const [en, ur] of V2_URDU_FIXED) rows.push({ area: "v2 lab fixed lines", key: en, english: en, urdu: ur });
  return rows;
}

/** RFC 4180 CSV with a byte order mark, so Excel and Google Sheets open the Urdu correctly. */
export function toCsv(rows: readonly SheetRow[]): string {
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [COLUMNS.join(","), ...rows.map((r) => [r.area, r.key, r.english, r.urdu, "", "", ""].map(cell).join(","))];
  return `﻿${lines.join("\r\n")}\r\n`;
}
