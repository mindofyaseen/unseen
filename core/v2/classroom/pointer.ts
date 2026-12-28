import { speakNumber } from "@unseen/engine";
import type { Space, Vec2 } from "@unseen/tactile-schema";

/**
 * The classroom laser pointer (Unseen 2.0, item 1.10). The teacher points at a place; every student
 * hears where it is from their own point: which way, how far, and the place itself. Press J (jump)
 * to go there. Our design; the words carry it without the sound.
 */
export function describePoint(target: Vec2, space: Space, from: Vec2 | null): string {
  const place = `x ${speakNumber(Math.round(target[0] * 100) / 100)}, y ${speakNumber(Math.round(target[1] * 100) / 100)}`;
  if (!from) return `Teacher points at ${place}.`;
  const dx = (target[0] - from[0]) / (space.x.max - space.x.min);
  const dy = (target[1] - from[1]) / (space.y.max - space.y.min);
  const d = Math.hypot(dx, dy);
  if (d < 0.02) return `Teacher points right where you are, at ${place}.`;
  const ud = dy > 0.38 * d ? "up" : dy < -0.38 * d ? "down" : "";
  const lr = dx > 0.38 * d ? "right" : dx < -0.38 * d ? "left" : "";
  const near = d < 0.15 ? "close" : d < 0.4 ? "a little way" : "far";
  return `Teacher points ${[ud, lr].filter(Boolean).join(" and ")}, ${near}, at ${place}. Press J to go there.`;
}

/** The pan and pitch of the pointer's chirp, from the student's point. */
export function pointerSound(target: Vec2, space: Space, from: Vec2 | null): { pan: number; hz: number } {
  const u = (target[1] - space.y.min) / (space.y.max - space.y.min);
  const pan = from ? Math.max(-1, Math.min(1, ((target[0] - from[0]) / (space.x.max - space.x.min)) * 2)) : 0;
  return { pan, hz: Math.round(330 * 2 ** (Math.max(0, Math.min(1, u)) * 2)) };
}
