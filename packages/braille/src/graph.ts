/**
 * A curve on one line of a refreshable Braille display (ADR-040).
 *
 * Each 8-dot cell is 2 columns by 4 rows, so a 40 cell display shows 80 samples across and 4
 * heights per row of cells. One row of cells is drawn: the student reads the shape of the whole
 * curve with one sweep of the fingers, and the cursor column is filled top to bottom so they can
 * feel where they are. Output is Unicode Braille (U+2800 to U+28FF), which NVDA, JAWS, VoiceOver
 * and TalkBack send to the display dot for dot.
 */

/** Unicode dot bits by column (left, right) and row (top to bottom). */
const DOT: readonly (readonly number[])[] = [
  [0x01, 0x02, 0x04, 0x40], // dots 1, 2, 3, 7
  [0x08, 0x10, 0x20, 0x80], // dots 4, 5, 6, 8
];

export interface BrailleGraphOptions {
  /** Cells on the display (default 40). */
  cells?: number;
  /** Vertical range; defaults to the samples' own minimum and maximum. */
  yMin?: number;
  yMax?: number;
  /** Index of the sample under the cursor: that column is filled. */
  cursor?: number;
}

/**
 * Draw samples (one per dot column, so up to 2 per cell) as one line of 8-dot Braille.
 * Samples that are not finite (gaps, asymptotes) leave the column empty.
 */
export function brailleGraph(samples: readonly number[], options: BrailleGraphOptions = {}): string {
  const cells = Math.max(1, Math.floor(options.cells ?? 40));
  const columns = cells * 2;
  const finite = samples.filter(Number.isFinite);
  const lo = options.yMin ?? (finite.length ? Math.min(...finite) : 0);
  const hi = options.yMax ?? (finite.length ? Math.max(...finite) : 1);
  const span = hi - lo || 1;
  const bits = new Array<number>(cells).fill(0);
  for (let c = 0; c < columns; c++) {
    const i = samples.length <= 1 ? 0 : Math.round((c * (samples.length - 1)) / (columns - 1));
    const cell = c >> 1;
    const side = DOT[c & 1]!;
    if (options.cursor !== undefined && samples.length > 1 && Math.round((options.cursor * (columns - 1)) / (samples.length - 1)) === c) {
      bits[cell] = (bits[cell] ?? 0) | side[0]! | side[1]! | side[2]! | side[3]!;
      continue;
    }
    const y = samples[i];
    if (y === undefined || !Number.isFinite(y) || y < lo || y > hi) continue;
    const row = 3 - Math.min(3, Math.floor(((y - lo) / span) * 4)); // 0 is the top row
    bits[cell] = (bits[cell] ?? 0) | side[row]!;
  }
  return bits.map((b) => String.fromCharCode(0x2800 + b)).join("");
}
