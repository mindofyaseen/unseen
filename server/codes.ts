import "server-only";
import { randomInt } from "node:crypto";
import { isDuplicate } from "./errors";

/** Six characters, no 0/O or 1/I, so a code read aloud or in Braille is never ambiguous: homework and study classes. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newLetterCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
export const isLetterCode = (s: string) => /^[A-HJ-NP-Z2-9]{6}$/.test(s);

/** Six digits, quick to type on a Braille display: live classes. */
export const newDigitCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

const TRIES = 8;

/** Runs an insert with a fresh code, and again with another one while the code is taken. */
export async function withFreshCode<T>(newCode: () => string, insert: (code: string) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await insert(newCode());
    } catch (error) {
      if (attempt === TRIES || !isDuplicate(error)) throw error;
    }
  }
}
