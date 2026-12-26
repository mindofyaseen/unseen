/**
 * Put the focus on the page's heading, or on the heading of the part the address names (`#how-long`), so
 * a screen reader starts where the eye does. The scroll stays where it is.
 */
export function focusHeading(): void {
  const part = document.getElementById(location.hash.slice(1));
  const h = part?.matches("h2, h3")
    ? part
    : (part?.querySelector<HTMLElement>("h2, h3") ??
      document.querySelector<HTMLElement>("#main h1"));
  if (!h) return;
  if (!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
  h.focus({ preventScroll: true });
}

/** About a second: longer than an update takes, short enough that nobody has moved on. */
const FRAMES = 60;

/**
 * Put the focus on something that the update just asked for brings to the page, such as the heading of a
 * result. On a busy device the next frame can come before the update, so it looks again until it is there.
 */
export function focusSoon(
  find: () => HTMLElement | null | undefined,
  options?: FocusOptions,
  frames = FRAMES,
): void {
  requestAnimationFrame(() => {
    const target = find();
    if (target) target.focus(options);
    else if (frames > 0) focusSoon(find, options, frames - 1);
  });
}
