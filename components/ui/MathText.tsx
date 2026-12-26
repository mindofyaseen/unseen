import type { ReactNode } from "react";
import { printMath, spokenTitle } from "@/components/lab/format";

/** Powers beyond squared and cubed as real superscripts: e^x, (1/2)^(t/5). */
function print(text: string): ReactNode[] {
  return printMath(text)
    .split(/\^(\([^()]*\)|-?[\w.]+)/)
    .map((part, i) =>
      i % 2 ? (
        <sup key={i}>
          {part.replace(/^\((.*)\)$/, "$1").replace(/-/g, "\u2212")}
        </sup>
      ) : (
        part
      ),
    );
}

/**
 * A title that may hold maths (Design Plan: "give a spoken equivalent. Distinguish x squared from two
 * times x"): print maths for the eye and words for the ear. Text without maths passes through.
 */
export function MathText({ text }: { text: string }) {
  const spoken = spokenTitle(text);
  return spoken === text ? (
    text
  ) : (
    <>
      <span aria-hidden="true">{print(text)}</span>
      <span className="sr-only">{spoken}</span>
    </>
  );
}
