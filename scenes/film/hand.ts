/**
 * The reader's hand (PLAN 5, "The hand"), as the soft limbs its shadow is made of: from where to where and
 * how thick at each end. Measured in centimetres from the fingertip that reads, x across the hand and y along it.
 * The film's shader and the still figure draw the same hand from it.
 */
export type Limb = readonly [
  from: readonly [number, number],
  to: readonly [number, number],
  thin: number,
  thick: number,
];

export const HAND = {
  index: [
    [[0, 0.62], [0.12, 3.2], 0.62, 0.76],
    [[0.12, 3.2], [0.7, 7.2], 0.76, 0.94],
  ],
  middle: [[2.15, 1.5], [2.35, 7.2], 0.66, 0.96],
  ring: [[4.15, 2.9], [3.9, 7.6], 0.62, 0.9],
  little: [[6.05, 5.3], [5.2, 8.6], 0.54, 0.8],
  thumb: [
    [[-3.1, 6.7], [-2, 9], 0.72, 0.92],
    [[-2, 9], [1, 12.2], 0.92, 1.5],
  ],
  palm: [[2.6, 9.6], [2.7, 12.4], 3.1, 2.6],
  arm: [[2.7, 13.6], [3.6, 40], 2.05, 3.4],
} as const satisfies Record<string, Limb | readonly Limb[]>;

/** The reader sits at the lower edge and the forearm comes from the right: cosine and sine of its turn. */
export const HAND_TURN = [0.875, 0.485] as const;
/** A student's hand, against the one measured. */
export const HAND_SIZE = 0.64;

/** Where a place on the hand lies on the page, from its fingertip: to the right and toward the reader. */
export const onHand = ([x, y]: readonly [number, number]): [number, number] => [
  HAND_SIZE * (HAND_TURN[0] * x + HAND_TURN[1] * y),
  HAND_SIZE * (HAND_TURN[0] * y - HAND_TURN[1] * x),
];
