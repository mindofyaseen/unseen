"use client";

import { useId, type ComponentProps } from "react";
import { useOnline } from "./connection";
import s from "./keepButton.module.css";

/**
 * The button that keeps something on this device, the same wherever it stands. While it works it cannot be
 * pressed again. With no connection it stays in its place and in the tab order, with the reason beside it.
 */
export function KeepButton({
  busy,
  onPress,
  needsInternet = true,
  className = "",
  "aria-describedby": described,
  ...rest
}: Omit<ComponentProps<"button">, "type" | "onClick"> & {
  busy: boolean;
  onPress: () => void;
  /** False once the copy is here and the same button opens it. */
  needsInternet?: boolean;
}) {
  const why = useId();
  const cut = useOnline() === false && needsInternet;
  const still = busy || cut;
  return (
    <>
      <button
        {...rest}
        type="button"
        className={`${s.keep} ${className}`}
        aria-disabled={still || undefined}
        aria-describedby={
          [cut && why, described].filter(Boolean).join(" ") || undefined
        }
        onClick={() => !still && onPress()}
      />
      {cut && (
        <span id={why} className="switch-why">
          Needs a connection
        </span>
      )}
    </>
  );
}
