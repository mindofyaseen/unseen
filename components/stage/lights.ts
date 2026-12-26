"use client";

import { deviceSetting, useDeviceSetting } from "@/components/settings/store";

/**
 * Light mode, the learner's own choice for the whole site (PLAN 5b, "One light"): every page is dark or
 * every page is light, and none changes by itself. Kept on this device; dark on a first visit.
 */
export const lights = deviceSetting("unseen.lights", (raw) => raw === true);
export const useLights = () => useDeviceSetting(lights);

/** The ground a page stands on, as `data-world` on <html>: night, or paper in light mode. */
export const worldOf = (light: boolean): "paper" | "dark" =>
  light ? "paper" : "dark";
