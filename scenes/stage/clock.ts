/**
 * The seconds since the last frame, for everything that eases with time. Never more than a tenth of a
 * second, so nothing jumps after a stall, and never less than none: a frame can carry a time from before
 * the stage was built, and an ease that runs backwards grows without end.
 */
export const stepBetween = (last: number, now: number): number =>
  Math.min(0.1, Math.max(0, (now - last) / 1000));
