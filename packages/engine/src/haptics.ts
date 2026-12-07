import type { CueEvent, Explorer } from "./explorer";
import type { CueKind } from "./sonify";

/**
 * Haptic feedback with graceful fallbacks (ADR-006). Audio always carries the information;
 * haptics only reinforce it. Drivers, in order of preference:
 *   1. Gamepad rumble (any controller with a vibration actuator, works on laptops)
 *   2. Web Vibration API (most Android phones)
 *   3. None (laptops, iPhone). The audio cues already cover every event.
 */

/** Vibration patterns in milliseconds: on, off, on, ... */
export const HAPTIC_PATTERNS: Partial<Record<CueKind, number[]>> = {
  "x-axis": [25],
  "y-axis": [25],
  grid: [8],
  boundary: [60, 40, 60],
  landmark: [40, 30, 90],
  element: [30],
  lock: [80],
  success: [50, 40, 50, 40, 150],
  error: [120],
};

export type HapticDriverKind = "gamepad" | "vibration" | "none";

interface GamepadActuator {
  playEffect(type: "dual-rumble", params: { duration: number; strongMagnitude: number; weakMagnitude: number; startDelay?: number }): Promise<unknown>;
}

function firstRumblePad(): GamepadActuator | null {
  const pads = typeof navigator !== "undefined" && "getGamepads" in navigator ? navigator.getGamepads() : [];
  for (const pad of pads) {
    const actuator = (pad as unknown as { vibrationActuator?: GamepadActuator } | null)?.vibrationActuator;
    if (actuator && typeof actuator.playEffect === "function") return actuator;
  }
  return null;
}

export function detectHapticDriver(): HapticDriverKind {
  if (firstRumblePad()) return "gamepad";
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") return "vibration";
  return "none";
}

export class Haptics {
  private enabled = true;
  private readonly unsubscribers: (() => void)[] = [];

  get driver(): HapticDriverKind {
    return detectHapticDriver();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  attach(explorer: Explorer): void {
    this.unsubscribers.push(explorer.on("cue", (c) => this.pulse(c)));
  }

  detach(): void {
    for (const off of this.unsubscribers.splice(0)) off();
  }

  pulse(cue: CueEvent): void {
    if (!this.enabled) return;
    const pattern = HAPTIC_PATTERNS[cue.kind];
    if (!pattern) return;
    const pad = firstRumblePad();
    if (pad) {
      // Pan maps to the left (strong) and right (weak) motors so a controller feels direction too.
      const right = (cue.pan + 1) / 2;
      let delay = 0;
      pattern.forEach((ms, i) => {
        if (i % 2 === 0) {
          void pad.playEffect("dual-rumble", { duration: ms, startDelay: delay, strongMagnitude: 1 - right * 0.7, weakMagnitude: 0.3 + right * 0.7 }).catch(() => {});
        }
        delay += ms;
      });
      return;
    }
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(pattern);
  }
}
