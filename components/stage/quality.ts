/**
 * Quality tiers for the 3D stage (ADR-042). The stage is decorative, so a lower tier only
 * changes what sighted visitors see, never what anyone can do.
 *
 * - 0: no WebGL, or the visitor asked to save data. A still picture; every feature still works.
 * - 1: phones, tablets and small machines. Lower pixel ratio, no extra effects.
 * - 2: laptops and desktops with room to spare.
 */
export type Tier = 0 | 1 | 2;

export interface DeviceSignals {
  webgl: boolean;
  saveData?: boolean;
  /** Windows high contrast or another forced colour scheme: the still picture is used. */
  forcedColors?: boolean;
  coarsePointer?: boolean;
  /** `navigator.deviceMemory` in GB, where the browser reports it. */
  deviceMemory?: number;
  /** `navigator.hardwareConcurrency`. */
  cores?: number;
}

export function chooseTier(d: DeviceSignals): Tier {
  if (!d.webgl || d.saveData || d.forcedColors) return 0;
  if (d.coarsePointer || (d.deviceMemory !== undefined && d.deviceMemory <= 4) || (d.cores !== undefined && d.cores <= 4)) return 1;
  return 2;
}

export interface TierSettings {
  /** Device pixel ratio range for the canvas. */
  dpr: [number, number];
  antialias: boolean;
}

export const TIER_SETTINGS: Record<Tier, TierSettings> = {
  0: { dpr: [1, 1], antialias: false },
  1: { dpr: [1, 1.25], antialias: false },
  2: { dpr: [1, 2], antialias: true },
};

/** Read the signals in the browser. Never throws: a failure counts as no WebGL. */
export function readDeviceSignals(): DeviceSignals {
  if (typeof window === "undefined") return { webgl: false };
  let webgl = false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    webgl = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webgl = false;
  }
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return {
    webgl,
    saveData: nav.connection?.saveData === true,
    forcedColors: window.matchMedia?.("(forced-colors: active)").matches ?? false,
    coarsePointer: window.matchMedia?.("(pointer: coarse)").matches ?? false,
    deviceMemory: nav.deviceMemory,
    cores: nav.hardwareConcurrency,
  };
}
