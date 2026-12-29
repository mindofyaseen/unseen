import { VOICE_ROUTES } from "@unseen/engine";
import {
  applyEvent,
  initialContext,
  type BrainContext,
  type BrainEvent,
} from "@/core/v2/voiceBrain";

/**
 * The voice brain's context for this browser tab: one per session, kept here so Speak can route a
 * phrase in the light of what is open. Pages tell it what changed with a window event, so they need
 * no import of the session:
 *
 *   dispatchEvent(new CustomEvent("unseen:brain", { detail: { type: "open_document", id, kind } }))
 *
 * The detail is any `BrainEvent` (open_document, read_position, scratchpad, open_playground and the
 * rest). `applyEvent` ignores an event that does not fit, so a bad detail changes nothing.
 */
export const BRAIN_EVENT = "unseen:brain";

let context: BrainContext = initialContext();

/** The context now. */
export const brainContext = (): BrainContext => context;

/** Apply one event to the session's context. */
export function applyBrainEvent(event: BrainEvent): BrainContext {
  context = applyEvent(context, event);
  return context;
}

/** Start a new session's context (tests, and a full sign out). */
export function resetBrain(page: BrainContext["page"] = "home"): void {
  context = initialContext(page);
}

/** For pages: report what changed. Same as dispatching the event by hand. */
export function reportBrain(event: BrainEvent): void {
  dispatchEvent(new CustomEvent<BrainEvent>(BRAIN_EVENT, { detail: event }));
}

/** The voice route a path belongs to, or null when no route names it. The longest match wins. */
export function routeOfPath(path: string): BrainContext["page"] | null {
  const clean = path.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
  let best: (typeof VOICE_ROUTES)[number] | null = null;
  for (const r of VOICE_ROUTES) {
    const exact = clean === r.href;
    const inside = r.href !== "/" && clean.startsWith(`${r.href}/`);
    if ((exact || inside) && (!best || r.href.length > best.href.length))
      best = r;
  }
  return best ? (best.id as BrainContext["page"]) : null;
}

/**
 * The student moved to a new path. A known page is a `navigate` event. A page with no voice route
 * (none is left today, but a new page may come first) keeps the page id but still closes what lived
 * on the page before, as leaving a page does.
 */
export function brainNavigated(path: string): BrainContext {
  const page = routeOfPath(path);
  if (page) return applyBrainEvent({ type: "navigate", page });
  applyBrainEvent({ type: "leave_diagram" });
  return applyBrainEvent({ type: "close_playground" });
}

/** Listen for pages' events. Returns the cleanup. */
export function listenForBrainEvents(): () => void {
  const on = (e: Event) => {
    const detail = (e as CustomEvent<unknown>).detail;
    if (detail && typeof detail === "object" && "type" in detail)
      applyBrainEvent(detail as BrainEvent);
  };
  addEventListener(BRAIN_EVENT, on);
  return () => removeEventListener(BRAIN_EVENT, on);
}
