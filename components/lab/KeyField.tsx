"use client";

import type { HTMLAttributes, ReactNode, Ref } from "react";
import s from "./lab.module.css";
import { useInputs } from "./useInputs";

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  ref?: Ref<HTMLDivElement>;
  /** What is explored here and with which keys, in a sentence or two. */
  label: string;
  /** What a screen reader calls the field. */
  about?: string;
  /** A short reminder for someone who sees the focus here. */
  children?: ReactNode;
}

/**
 * Where the keys work while exploring. A screen reader hands the arrow keys only to an application
 * region, so Start puts the focus here. Where no keyboard is likely the field stays out of sight
 * until it has the focus.
 */
export function KeyField({
  label,
  about = "sound diagram",
  children = "Keys work here. Esc to stop.",
  className,
  ...rest
}: Props) {
  const { keys } = useInputs();
  return (
    <div
      {...rest}
      tabIndex={0}
      role="application"
      aria-roledescription={about}
      aria-label={label}
      className={className ?? (keys ? s.app : `${s.app} ${s.appQuiet}`)}
    >
      <span aria-hidden="true">{children}</span>
    </div>
  );
}
