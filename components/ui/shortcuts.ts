"use client";

import { useEffect, useEffectEvent } from "react";
import { deviceSetting, useDeviceSetting } from "@/components/settings/store";

/**
 * Single letters that work anywhere on a page: V to speak, I for the time left in a test, R to hear a
 * reveal again. They never run while someone is typing, and Access can turn them all off (WCAG 2.1.4).
 * Keys inside a diagram are not among them: those work only while exploring.
 */
const setting = deviceSetting("unseen.shortcuts", (raw) => raw !== false);
export const saveShortcuts = setting.save;
export const useShortcutsOn = () => useDeviceSetting(setting);

const NOT_TYPED =
  /^(button|checkbox|color|file|image|radio|range|reset|submit)$/;
/** Whether a key pressed here would type something, or pick from a list by its first letter. */
export function takesText(target: EventTarget | null): boolean {
  const el = (target as HTMLElement | null)?.closest?.(
    "input, select, textarea, [contenteditable]:not([contenteditable=false])",
  );
  return !!el && !(el instanceof HTMLInputElement && NOT_TYPED.test(el.type));
}

/** Run `onDown` when the letter is pressed, and `onUp` when it is let go. */
export function useShortcut(
  letter: string,
  onDown: () => void,
  onUp?: () => void,
) {
  const down = useEffectEvent(onDown);
  const up = useEffectEvent(() => onUp?.());
  useEffect(() => {
    let held = false;
    const isLetter = (e: KeyboardEvent) => e.key.toLowerCase() === letter;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isLetter(e) || e.repeat || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!setting.load() || takesText(e.target)) return;
      e.preventDefault();
      held = true;
      down();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!held || !isLetter(e)) return;
      held = false;
      up();
    };
    addEventListener("keydown", onKeyDown);
    addEventListener("keyup", onKeyUp);
    return () => {
      removeEventListener("keydown", onKeyDown);
      removeEventListener("keyup", onKeyUp);
    };
  }, [letter]);
}
