"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GROUPS, groupOf } from "./siteMap";

/** The header's five things to do. The one you are in carries the orange point: orange means "you are here". */
export function NavLinks() {
  const path = usePathname();
  const here = groupOf(path);
  return (
    <nav aria-label="Main" className="site-nav">
      {GROUPS.map(({ main }, i) => (
        <Link
          key={main.href}
          href={main.href}
          aria-current={
            path === main.href ? "page" : i === here ? "true" : undefined
          }
        >
          {main.title}
        </Link>
      ))}
    </nav>
  );
}
