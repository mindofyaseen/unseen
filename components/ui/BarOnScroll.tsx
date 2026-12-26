"use client";

import { useEffect } from "react";
import { barAfter, barAt } from "./bar";

/** Keeps `data-bar` on <html>: "away" as you read down, "over" once you scroll up, absent at the top. */
export function BarOnScroll() {
  useEffect(() => {
    const html = document.documentElement;
    let now = barAt(scrollY);
    const show = () => {
      if (now[0] === "top") delete html.dataset.bar;
      else html.dataset.bar = now[0];
    };
    const onScroll = () => {
      const [was] = now;
      now = barAfter(scrollY, now);
      if (now[0] !== was) show();
    };
    show();
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      removeEventListener("scroll", onScroll);
      delete html.dataset.bar;
    };
  }, []);
  return null;
}
