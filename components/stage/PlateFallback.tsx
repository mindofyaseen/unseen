"use client";

import { useMemo } from "react";
import { layoutTactile, pageToSvg } from "@unseen/braille";
import type { TactileDoc } from "@unseen/tactile-schema";

/** The still picture for tier 0: the tactile page itself, drawn as SVG. Built only when shown. */
export default function PlateFallback({ doc }: { doc: TactileDoc }) {
  const src = useMemo(() => `data:image/svg+xml;utf8,${encodeURIComponent(pageToSvg(layoutTactile(doc, { paper: "print-small", printText: false }).graphic))}`, [doc]);
  // A data URL drawing: next/image would add nothing.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" />;
}
