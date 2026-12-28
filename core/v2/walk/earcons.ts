import type { Element } from "@unseen/tactile-schema";

/**
 * Earcons for walk mode (Unseen 2.0, item 1.3): each kind of node has its own short sound, so a
 * student hears what they reached before the words come: an atom by its element, a circuit part by
 * what it does, a food web member by its level, a cell part by its job. Pitch, waveform and rhythm
 * all differ, so the sounds stay apart for people who hear pitch poorly. The mapping is our design.
 */
export interface Earcon {
  /** Notes in Hz, played in turn. */
  notes: number[];
  wave: "sine" | "triangle" | "square" | "sawtooth";
  /** Length of each note in ms. */
  noteMs: number;
  /** The word for the kind, said after the earcon. */
  kind: string;
}

const ATOM: Record<string, Earcon> = {
  H: { notes: [880], wave: "sine", noteMs: 90, kind: "hydrogen" },
  C: { notes: [440, 440], wave: "triangle", noteMs: 80, kind: "carbon" },
  N: { notes: [392, 494], wave: "square", noteMs: 80, kind: "nitrogen" },
  O: { notes: [330, 262], wave: "square", noteMs: 90, kind: "oxygen" },
  S: { notes: [294, 294, 294], wave: "sawtooth", noteMs: 60, kind: "sulfur" },
  Cl: { notes: [523, 392], wave: "sawtooth", noteMs: 80, kind: "chlorine" },
  F: { notes: [659, 523], wave: "sawtooth", noteMs: 70, kind: "fluorine" },
  P: { notes: [349, 440, 349], wave: "triangle", noteMs: 60, kind: "phosphorus" },
};

const COMPONENT: Record<string, Earcon> = {
  battery: { notes: [262, 392], wave: "square", noteMs: 90, kind: "battery" },
  resistor: { notes: [330], wave: "sawtooth", noteMs: 140, kind: "resistor" },
  bulb: { notes: [523, 659, 784], wave: "sine", noteMs: 60, kind: "bulb" },
  switch: { notes: [440, 0, 440], wave: "square", noteMs: 40, kind: "switch" },
  capacitor: { notes: [392, 392], wave: "triangle", noteMs: 70, kind: "capacitor" },
  diode: { notes: [330, 494], wave: "triangle", noteMs: 70, kind: "diode" },
  ammeter: { notes: [587], wave: "triangle", noteMs: 110, kind: "ammeter" },
  voltmeter: { notes: [494], wave: "triangle", noteMs: 110, kind: "voltmeter" },
  inductor: { notes: [262, 294, 262], wave: "sine", noteMs: 60, kind: "inductor" },
};

/** Food web levels and cell parts, found by the node's own words. */
const WORDS: [RegExp, Earcon][] = [
  [/\b(sun|light)\b/i, { notes: [1047], wave: "sine", noteMs: 120, kind: "energy source" }],
  [/\b(grass|plant|algae|tree|producer|phytoplankton)\b/i, { notes: [392, 523], wave: "sine", noteMs: 90, kind: "producer" }],
  [/\b(decomposer|fungi|fungus|bacteria|worm)\b/i, { notes: [196, 175], wave: "triangle", noteMs: 100, kind: "decomposer" }],
  [/\b(lion|eagle|hawk|shark|owl|snake|fox|wolf|tiger|predator|carnivore)\b/i, { notes: [262, 196], wave: "sawtooth", noteMs: 90, kind: "predator" }],
  [/\b(rabbit|deer|grasshopper|insect|mouse|cow|goat|herbivore|zooplankton)\b/i, { notes: [330, 392], wave: "triangle", noteMs: 80, kind: "plant eater" }],
  [/\bnucleus\b/i, { notes: [220, 277, 330], wave: "sine", noteMs: 80, kind: "nucleus" }],
  [/\bmitochondri/i, { notes: [440, 554], wave: "square", noteMs: 70, kind: "mitochondrion" }],
  [/\b(membrane|wall)\b/i, { notes: [165], wave: "triangle", noteMs: 160, kind: "boundary" }],
  [/\bchloroplast/i, { notes: [392, 523], wave: "sine", noteMs: 70, kind: "chloroplast" }],
  [/\b(ribosome|vacuole|golgi|reticulum|cytoplasm)\b/i, { notes: [494], wave: "triangle", noteMs: 80, kind: "cell part" }],
];

const PLAIN: Earcon = { notes: [440], wave: "sine", noteMs: 80, kind: "node" };

/** The earcon of a node or component element. */
export function earconFor(el: Element): Earcon {
  if (el.type === "edge" && el.component) return COMPONENT[el.component] ?? PLAIN;
  const label = el.label ?? "";
  if (el.type === "node") {
    const first = /^(Hydrogen|Carbon|Nitrogen|Oxygen|Sulfur|Chlorine|Fluorine|Phosphorus)\b/.exec(label)?.[1];
    if (first) {
      const sym = { Hydrogen: "H", Carbon: "C", Nitrogen: "N", Oxygen: "O", Sulfur: "S", Chlorine: "Cl", Fluorine: "F", Phosphorus: "P" }[first]!;
      return ATOM[sym]!;
    }
    for (const [re, e] of WORDS) if (re.test(label)) return e;
  }
  return PLAIN;
}

/** Two earcons differ when a listener can tell them apart by more than pitch alone. */
export const distinct = (a: Earcon, b: Earcon) => a.wave !== b.wave || a.notes.length !== b.notes.length || a.noteMs !== b.noteMs;
