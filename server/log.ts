import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

/**
 * One id per request (WA-F16). `route` opens the scope, every JSON log line written inside it carries the
 * id, and the answer sends it back in `x-request-id`, so a teacher who reports a failure can quote it and
 * the log line is found at once. The id is ours: a caller's header is never trusted or echoed.
 */
const scope = new AsyncLocalStorage<{ requestId: string }>();

export const newRequestId = () => randomUUID().replace(/-/g, "").slice(0, 16);

/** Runs `work` with `requestId` as the id of every log line written inside it. */
export const withRequestId = <T>(requestId: string, work: () => T): T => scope.run({ requestId }, work);

/** The id of the request being served, or undefined outside a route. */
export const currentRequestId = (): string | undefined => scope.getStore()?.requestId;

/** A log line as JSON, with the request id when there is one. */
export const logLine = (fields: object): string => {
  const requestId = currentRequestId();
  return JSON.stringify(requestId ? { ...fields, requestId } : fields);
};
