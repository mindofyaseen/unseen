import { z } from "zod";

/**
 * Student made tours (Unseen 2.0). A student explores a built in diagram, drops up to 12 stops and
 * writes a short note at each one. The tour travels in the address fragment ("#tour=..."), which
 * browsers never send to a server, as base64url JSON with a size cap. Opening the link plays it.
 */
export const MAX_STOPS = 12;
export const MAX_NOTE = 200;
export const MAX_TITLE = 80;
/** The longest encoded tour a link may carry, in characters. */
export const MAX_ENCODED = 6000;

// Plain text: no control characters, runs of white space become one space.
const plain = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1, "Write a few words.").max(max, `Keep it to ${max} characters.`));

const coord = z.number().finite().min(-1e6).max(1e6);

export const TourStopSchema = z.strictObject({ at: z.tuple([coord, coord]), note: plain(MAX_NOTE) });
export const StudentTourSchema = z.strictObject({
  docId: z.string().regex(/^[a-z0-9-]{1,64}$/, "That is not a built in diagram."),
  title: plain(MAX_TITLE),
  stops: z.array(TourStopSchema).min(1, "Add at least one stop.").max(MAX_STOPS, `A tour has at most ${MAX_STOPS} stops.`),
});
export type TourStop = z.infer<typeof TourStopSchema>;
export type StudentTour = z.infer<typeof StudentTourSchema>;

export type TourRead = { ok: true; tour: StudentTour } | { ok: false; problem: string };

function toBase64Url(text: string): string {
  let bin = "";
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(code: string): string {
  const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Checks a tour and turns it into the text after "#tour=". Throws a ZodError on a bad tour. */
export function encodeTour(tour: StudentTour): string {
  const code = toBase64Url(JSON.stringify(StudentTourSchema.parse(tour)));
  if (code.length > MAX_ENCODED) throw new RangeError("This tour is too long for a link. Shorten some notes.");
  return code;
}

export const tourLink = (origin: string, path: string, tour: StudentTour) => `${origin}${path}#tour=${encodeTour(tour)}`;

/** Reads an address fragment ("#tour=..."). Never throws. */
export function readTourHash(hash: string): TourRead | null {
  const code = new URLSearchParams(hash.replace(/^#/, "")).get("tour");
  if (code === null) return null;
  if (code.length === 0 || code.length > MAX_ENCODED || !/^[A-Za-z0-9_-]+$/.test(code)) return { ok: false, problem: "This tour link is damaged." };
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(code));
  } catch {
    return { ok: false, problem: "This tour link is damaged." };
  }
  const parsed = StudentTourSchema.safeParse(raw);
  return parsed.success ? { ok: true, tour: parsed.data } : { ok: false, problem: "This tour link does not hold a tour Unseen can play." };
}

const num = (n: number) => String(Math.round(n * 100) / 100);
export const sayAt = ([x, y]: readonly [number, number]) => `x ${num(x)}, y ${num(y)}`;

/** The spoken lines for one stop. withAt adds the coordinates, for when the Lab cannot move there. */
export function stopLines(tour: StudentTour, index: number, withAt = false): string[] {
  const stop = tour.stops[index];
  if (!stop) return [`There is no stop ${index + 1}.`];
  const head = `Stop ${index + 1} of ${tour.stops.length}${withAt ? `, at ${sayAt(stop.at)}` : ""}.`;
  const lines = [head, stop.note];
  if (index === tour.stops.length - 1) lines.push("That is the end of the tour.");
  return lines;
}

/** Plays a tour stop by stop: a pure generator of the spoken lines, one array per stop. */
export function* playTour(tour: StudentTour, withAt = false): Generator<string[], void, unknown> {
  for (let i = 0; i < tour.stops.length; i++) yield stopLines(tour, i, withAt);
}
