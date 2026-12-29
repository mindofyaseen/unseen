import { actionLabel, type BrainAction } from "./actions";
import { applyEvent, type BrainContext } from "./context";

/**
 * The voice brain (Unseen 2.0): one context aware router for the site wide voice assistant.
 * Tier 1 is local and free (`route`), tier 2 is one grounded model call (`buildGroundedRequest`,
 * `parseGroundedReply`) sent by the server through an AIProvider. Both answer only with a
 * BrainAction that `isBrainAction` allows in the current context.
 */
export * from "./actions";
export * from "./context";
export * from "./grounded";
export * from "./router";

/** The context after an action ran: its label joins the short history. */
export function remember(ctx: BrainContext, action: BrainAction): BrainContext {
  return applyEvent(ctx, { type: "acted", label: actionLabel(action) });
}
