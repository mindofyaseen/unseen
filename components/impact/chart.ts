/**
 * One chart, three readings (Design Plan, "18 Impact"): the same values drawn, read in a table and
 * heard in the same order. A missing value is a gap with its own cue, never a zero.
 */
export interface Point {
  label: string;
  value: number | null;
}

/** A noun for one and for many: "event", "events". */
type Noun = readonly [one: string, many: string];

export interface Series {
  /** Values that stand in order of time, or groups that do not depend on each other. */
  kind: "categories" | "days";
  /** What the values are, as it is said before they play: "Events each day". */
  name: string;
  /** What a value counts. */
  unit: Noun;
  /** What a label names: a day, a subject, a format. */
  group: Noun;
  /** The whole truth when every value is zero or there is no value at all. */
  none: string;
  points: readonly Point[];
}

type Known = Point & { value: number };
const known = (points: readonly Point[]) =>
  points.filter((p): p is Known => p.value !== null);

/** The value the highest note stands for: zero when there is nothing to hear. */
export const top = (points: readonly Point[]) =>
  Math.max(0, ...known(points).map((p) => p.value));

/** Notes from low to high across two octaves, so a bigger value is a higher note. */
const LOW = 220;
const HIGH = 880;

export interface Tone {
  hz: number;
  pan: number;
}

/** Each value as a note in order, or null where it is missing. Zero is the lowest note, not silence. */
export function chartTones(points: readonly Point[]): (Tone | null)[] {
  const max = top(points);
  return points.map((p, i) => {
    if (p.value === null) return null;
    const t = max > 0 ? p.value / max : 0;
    const pan = points.length > 1 ? (i / (points.length - 1)) * 1.6 - 0.8 : 0;
    return { hz: LOW * Math.pow(HIGH / LOW, t), pan };
  });
}

/** A number the way every figure on the page writes it. */
export const digits = (n: number) => n.toLocaleString("en-US");
const count = (n: number, [one, many]: Noun) =>
  `${digits(n)} ${n === 1 ? one : many}`;
const list = (names: string[]) =>
  names.length < 2
    ? names.join()
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** One value in words: "Dec 3: 14 events", or "Dec 3: 14" where the unit already stands beside it. */
export const heard = ({ label, value }: Point, unit?: Noun) =>
  `${label}: ${value === null ? "unavailable" : unit ? count(value, unit) : digits(value)}`;

/** What is about to play, said before the first note: the series, its order and its scale. */
export function introduction({ kind, name, group, points }: Series): string {
  const order = kind === "days" ? "in order" : "in table order";
  const gap = points.some((p) => p.value === null)
    ? ` An unavailable ${group[0]} has its own sound.`
    : "";
  return `${name}. ${count(points.length, group)} ${order}. The lowest note is 0, the highest is ${digits(top(points))}.${gap}`;
}

/**
 * What the numbers support and nothing more: the total and what has the most. One part of a series
 * is never compared with another: a few days are no trend.
 */
export function finding({ unit, group, none, points }: Series): string {
  const values = known(points);
  const missing = points.length - values.length;
  if (missing && !values.length)
    return "These figures are unavailable right now.";
  const gap = missing
    ? ` ${count(missing, group)} ${missing === 1 ? "is" : "are"} unavailable.`
    : "";
  const max = top(values);
  if (!max) return none + gap;
  const total = `${count(
    values.reduce((sum, p) => sum + p.value, 0),
    unit,
  )} in ${count(values.length, group)}`;
  const most = values.filter((p) => p.value === max);
  if (values.length === 1) return `${total}, ${most[0]!.label}.${gap}`;
  if (most.length === values.length)
    return `${total}, the same in each: ${digits(max)}.${gap}`;
  const who =
    most.length > 3
      ? count(most.length, group)
      : list(most.map((p) => p.label));
  return most.length === 1
    ? `${total}. ${who} has the most: ${digits(max)}.${gap}`
    : `${total}. ${who} have the most: ${digits(max)} each.${gap}`;
}
