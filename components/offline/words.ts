/** A count as a narrator says it: "1 step" or "12 steps". */
export const counted = (count: number, thing: string): string =>
  `${count} ${thing}${count === 1 ? "" : "s"}`;

/** A size as a narrator says it: "1.2 megabytes" or "340 kilobytes". */
export function spokenSize(bytes: number): string {
  if (bytes >= 999_500) return `${(bytes / 1_000_000).toFixed(1)} megabytes`;
  return counted(Math.max(1, Math.round(bytes / 1000)), "kilobyte");
}

/** Why nothing more can be saved. */
export const NO_ROOM =
  "This device has no room left. Remove an offline copy you no longer need, then try again.";

/** The day a copy was saved, "22 December 2026", with the time when the day alone cannot tell two apart. */
export function savedOn(iso: string, withTime = false): string {
  const at = new Date(iso);
  const day = at.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  if (!withTime) return day;
  return `${day} at ${at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}
