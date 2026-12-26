import "server-only";

/**
 * Failures. Server code throws; `failure` in http.ts turns whatever arrives into one answer.
 * An ApiError is a failure the caller should hear about: an HTTP status and a stable code. The code
 * is the contract (docs/API_HANDOFF.md) and the only text a caller sees.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** Extra fields for the answer, seconds to wait before trying again, and what went wrong (for the log only). */
    readonly detail: { body?: Record<string, unknown>; retryAfter?: number; cause?: unknown } = {},
  ) {
    super(code, { cause: detail.cause });
    this.name = "ApiError";
  }
}

/** The value, or 404 `not_found` when there is none: null, undefined, false, "" or zero rows. */
export function found<T>(value: T | null | undefined | false | 0 | ""): T {
  if (!value) throw new ApiError(404, "not_found");
  return value;
}

/** The database already has a row with this unique value. */
export const isDuplicate = (error: unknown) => (error as { code?: unknown } | null)?.code === "23505";

/**
 * Names for "nothing is wrong with the request, try again". The AWS ones are the retryable group of the
 * amazon-bedrock skill; a denied, malformed or unknown request is never in it.
 */
const NAMES = new Set([
  "AbortError",
  "TimeoutError",
  "ThrottlingException",
  "ModelTimeoutException",
  "ModelErrorException",
  "ModelNotReadyException",
  "ServiceUnavailableException",
  "InternalServerException",
  "SlowDown",
  "ServiceUnavailable",
  "InternalError",
]);

/** Node and fetch: the other side could not be reached or stopped answering. */
const NETWORK = /^(ECONNREFUSED|ECONNRESET|ECONNABORTED|ETIMEDOUT|ENOTFOUND|EPIPE|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|UND_ERR_[A-Z_]+)$/;

/** Postgres: connection lost (08), out of resources (53), shutting down (57P), timed out, or lost a race for a lock. */
const POSTGRES = /^(08[0-9A-Z]{3}|53[0-9A-Z]{3}|57P0[123]|57014|40001|40P01|55P03)$/;

/** node-postgres reports these without a code. */
const POSTGRES_CLIENT = /^(timeout exceeded when trying to connect|Connection terminated|Query read timeout)/;

/** True for a fault of the network or a service that can pass by itself, so the same request may work later. */
export function isTemporary(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 3) return false;
  if (error instanceof ApiError) return error.status === 503;
  const e = error as { name?: string; code?: unknown; status?: number; message?: string; cause?: unknown; $fault?: string };
  if (NAMES.has(e.name ?? "") || e.$fault === "server") return true;
  if (typeof e.code === "string" && (NETWORK.test(e.code) || POSTGRES.test(e.code))) return true;
  if (e.name === "DatabaseConnectorError") return !e.status || e.status === 429 || e.status >= 500;
  return POSTGRES_CLIENT.test(e.message ?? "") || isTemporary(e.cause, depth + 1);
}

/** One line for the log: what failed and where, never a request body. */
export function describe(error: unknown): { error: string; at?: string } {
  if (!(error instanceof Error)) return { error: String(error).slice(0, 300) };
  const code = (error as { code?: unknown }).code;
  const cause = error.cause instanceof Error ? ` (${error.cause.name}: ${error.cause.message})` : "";
  return {
    error: `${error.name}${code && error.name !== "ApiError" ? ` ${String(code)}` : ""}: ${error.message}${cause}`.slice(0, 300),
    at: error.stack?.split("\n").find((l) => l.trim().startsWith("at "))?.trim().slice(0, 200),
  };
}
