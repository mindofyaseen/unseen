import { soundForCue, type SoundId } from "@unseen/engine";
import { FIND_AT, SEARCH, STUDENTS } from "./classroom";
import { WAVE_AT, homeClock } from "./coda";
import type { FilmCue } from "./cues";
import {
  FIELD_IDS,
  LOWEST_RING,
  TEACH_BORN,
  W,
  fieldCenter,
  fieldPing,
  type Anchors,
} from "./director";
import { fieldDoc } from "./field";

/** The corridor and the class are this wide for the ear: so far from the middle is fully to one side. */
const ROOM = 9;
/** There the camera looks down world z, so world -x is to our right. */
const side = (x: number) => Math.max(-1, Math.min(1, -x / ROOM)) || 0;

/** What a diagram of the corridor answers: its own first key point. The surface's is its highest place. */
function answer(id: (typeof FIELD_IDS)[number]): SoundId {
  const doc = fieldDoc(id);
  if (!doc) return "peak";
  return soundForCue("landmark", doc.landmarks[0]?.kind ?? "custom");
}

/** Every sound of the film in the order they ring. Its running note is not here: see `noteAt`. */
export function filmCues(a: Anchors): FilmCue[] {
  const cues: FilmCue[] = [
    { at: LOWEST_RING, sound: "vertex", pan: 0 },
    { at: W.turnAround[1], sound: "note", pan: 0 },
    ...FIELD_IDS.map((id, k) => ({
      at: fieldPing(k, a),
      sound: answer(id),
      pan: side(fieldCenter(k)[0]),
    })),
    { at: TEACH_BORN, sound: "param", pan: 0 },
    ...STUDENTS.map(([x], i) => ({
      at: FIND_AT[i]! + SEARCH,
      sound: "valley" as const,
      pan: side(x),
    })),
    { at: homeClock(1, WAVE_AT), sound: "vertex", pan: 0 },
  ];
  return cues.sort((u, v) => u.at - v.at);
}
