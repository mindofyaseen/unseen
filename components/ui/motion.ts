"use client";

import { useSyncExternalStore } from "react";
import { deviceSetting, useDeviceSetting } from "@/components/settings/store";

/**
 * Whether things may move. The device's own request for less motion always counts; the Motion switch
 * in Settings turns motion off on any device (Design Plan, "Offer motion off from the header").
 * `<html data-motion="off">` carries the answer to the one CSS rule in `globals.css`.
 */
const QUERY = "(prefers-reduced-motion: reduce)";
const allowed = deviceSetting("unseen.motion", (raw) => raw !== false);

export const saveMotion = allowed.save;
/** The learner's own choice, apart from what the device asks for. */
export const useMotionChoice = () => useDeviceSetting(allowed);

/** True when nothing should move, for code that decides at the moment it acts. */
export const reducedMotion = () => !allowed.load() || matchMedia(QUERY).matches;

const subscribe = (listener: () => void) => {
  const device = matchMedia(QUERY);
  const off = allowed.subscribe(listener);
  device.addEventListener("change", listener);
  return () => {
    off();
    device.removeEventListener("change", listener);
  };
};
/** The same answer for a component, updated when either side changes. */
export const useReducedMotion = () =>
  useSyncExternalStore(subscribe, reducedMotion, () => false);
