"use client";

import { lights, useLights } from "@/components/stage/lights";
import { Icon } from "./Icon";

/**
 * Dark or light for the whole site, one press away on every page (PLAN 5b, "One light"). The button says
 * what it will do; the same choice is Dark mode in Settings.
 */
export function LightSwitch() {
  const light = useLights();
  const next = light ? "Dark" : "Light";
  return (
    <button
      type="button"
      className="light-switch"
      aria-label={`${next} mode`}
      title={`${next} mode`}
      onClick={() => lights.save(!light)}
    >
      <Icon name={light ? "moon" : "sun"} />
      <span className="light-word">{next}</span>
    </button>
  );
}
