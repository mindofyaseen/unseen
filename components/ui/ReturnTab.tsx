"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";
import { isDetour, useOrigin } from "./origin";

/**
 * The way back from a detour (PLAN 5b, "The way back"; Motion Guide, "U Utility detour"): opened from
 * the middle of something, Voice settings, Offline and Privacy say where that was. It goes back the way
 * the browser's Back does: the same diagram, scroll and control, and nothing starts to play.
 */
export function ReturnTab() {
  const path = usePathname();
  const from = useOrigin();
  if (!from || !isDetour(path)) return null;
  return (
    <p className="return-tab">
      <Link href={from.href} scroll={false} data-back>
        <Icon name="left" />
        Back to {from.title}
      </Link>
    </p>
  );
}
