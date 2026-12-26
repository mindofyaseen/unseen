import { speakable } from "@unseen/engine";

/** A number as print shows it: at most two decimals and a true minus sign. */
export const num = (v: number) =>
  (Math.round(v * 100) / 100).toString().replace("-", "\u2212");

/** A point as print shows it: (0, −4). */
export const formatPoint = (at: readonly [number, number]) =>
  `(${num(at[0])}, ${num(at[1])})`;

/** What makes a title maths and not a name: a power, an equals sign or a spaced division. */
const MATHS = /\^|\s[=/]\s/;

/** A title as a narrator says it: "y equals x squared minus 4". A class called 10/B stays as it is. */
export const spokenTitle = (t: string) => (MATHS.test(t) ? speakable(t) : t);

/** Print math for a title, where only plain text fits: x^2 as x², a spaced minus as a true minus sign. */
export const printMath = (t: string) =>
  t
    .replace(/\^2\b/g, "\u00b2")
    .replace(/\^3\b/g, "\u00b3")
    .replace(/ - /g, " \u2212 ");
