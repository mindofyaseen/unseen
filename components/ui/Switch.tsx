"use client";

import { useId } from "react";
import { Icon, type IconName } from "./Icon";

/**
 * A switch says On or Off at once while its thumb slides for 120 ms (Motion Guide). `why` says what
 * keeps it from changing: it stays readable and in the tab order, with the reason beside it.
 */
export function Switch({
  label,
  icon,
  on,
  onChange,
  why,
}: {
  label: string;
  icon: IconName;
  on: boolean;
  onChange: (next: boolean) => void;
  why?: string;
}) {
  const id = useId();
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-disabled={why ? true : undefined}
        aria-describedby={why ? id : undefined}
        className="switch"
        onClick={() => !why && onChange(!on)}
      >
        <Icon name={icon} />
        <span className="switch-label">{label}</span>
        <span className="switch-track" aria-hidden="true">
          <span className="switch-thumb" />
        </span>
        <span className="switch-state">{on ? "On" : "Off"}</span>
      </button>
      {why && (
        <p id={id} className="switch-why">
          {why}
        </p>
      )}
    </>
  );
}
