import "server-only";
import type { z } from "zod";
import { ApiError, describe, isTemporary } from "./errors";
import { currentRequestId, logLine, newRequestId, withRequestId } from "./log";

const NO_STORE = { "cache-control": "no-store" };

/** JSON response that is never cached by browsers or the CDN. */
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...headers } });

/** JSON response every visitor gets the same, so browsers and the CDN may keep it. */
export const cached = (body: unknown, cacheControl = "public, max-age=3600", headers: Record<string, string> = {}) =>
  Response.json(body, { headers: { "cache-control": cacheControl, ...headers } });

/** Seconds a caller should wait after a fault that passes by itself. */
const RETRY_AFTER = 5;

/** Table rules a request can break by being too big (migrations: `pg_column_size`). */
const SIZE_RULES = new Set(["classrooms_doc_check", "assignments_doc_check", "submissions_answer_check", "submissions_actions_check"]);

/** What the storage limits of the database say (ADR-068). */
const STORAGE_RULES: Record<string, ApiError> = {
  UN001: new ApiError(409, "quota_reached"),
  "53100": new ApiError(503, "storage_full"),
};

/**
 * The one place where a failure becomes an answer. An ApiError says its own status and code. A fault
 * that passes by itself is 503 with `unavailable` (or the route's own word for it) and Retry-After.
 * Anything else is a bug: 500, and the log line says where.
 */
function failure(name: string, error: unknown, unavailable: string): { status: number; body: Record<string, unknown>; headers: Record<string, string> } {
  const pg = error as { code?: string; constraint?: string } | null;
  const known =
    error instanceof ApiError
      ? error
      : pg?.code === "23514" && SIZE_RULES.has(pg.constraint ?? "")
        ? new ApiError(413, "too_large")
        : (STORAGE_RULES[pg?.code ?? ""] ?? (isTemporary(error) ? new ApiError(503, "unavailable", { retryAfter: RETRY_AFTER }) : new ApiError(500, "internal_error")));
  // A refusal we chose ourselves (no backend, budget reached) is not worth a line per request.
  if (known.status >= 500 && (error !== known || known.cause)) {
    console.error(logLine({ msg: "request failed", route: name, status: known.status, code: known.code, ...describe(error) }));
  }
  return {
    status: known.status,
    // A server fault carries the request id in the body too, so it can be read out and reported.
    body: { error: known.code === "unavailable" ? unavailable : known.code, ...known.detail.body, ...(known.status >= 500 && currentRequestId() ? { requestId: currentRequestId() } : {}) },
    headers: known.detail.retryAfter ? { "retry-after": String(known.detail.retryAfter) } : {},
  };
}

/**
 * The request id and the time the server spent (WA-F16, WA-F23). Server-Timing lets a browser's
 * network panel and the latency check tell server time from network time. A response with locked
 * headers (a redirect) is sent as it is.
 */
function stamp(response: Response, requestId: string, started: number): Response {
  try {
    response.headers.set("x-request-id", requestId);
    response.headers.set("server-timing", `app;dur=${(performance.now() - started).toFixed(1)}`);
  } catch {
    // Immutable headers: nothing to add.
  }
  return response;
}

/** A route handler: `run` answers or throws, and every failure is answered the same way. */
export function route<C = unknown>(name: string, run: (request: Request, context: C) => Response | Promise<Response>, unavailable = "unavailable") {
  return async (request: Request, context?: C): Promise<Response> => {
    const started = performance.now();
    const requestId = newRequestId();
    return withRequestId(requestId, async () => {
      try {
        return stamp(await run(request, context as C), requestId, started);
      } catch (error) {
        const { status, body, headers } = failure(name, error, unavailable);
        return stamp(json(body, status, headers), requestId, started);
      }
    });
  };
}

/** Request bodies: most hold a few fields; a diagram or a homework answer with its replay needs more. */
const SMALL_BODY = 64 * 1024;
export const DOC_BODY = 1024 * 1024;

async function readText(request: Request, maxBytes: number): Promise<string> {
  const tooLarge = new ApiError(413, "too_large");
  if (Number(request.headers.get("content-length")) > maxBytes) throw tooLarge;
  const reader = request.body?.getReader();
  if (!reader) return "";
  // The header is the caller's word, so the bytes are counted too.
  const chunks: Uint8Array[] = [];
  for (let size = 0; ; ) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString("utf8");
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge;
    }
    chunks.push(value);
  }
}

/** The request's JSON body, checked. Throws 400 `invalid_body` (or the given failure) and 413 `too_large`. */
export async function readJson<S extends z.ZodType>(request: Request, schema: S, options: { maxBytes?: number; invalid?: ApiError } = {}): Promise<z.output<S>> {
  const text = await readText(request, options.maxBytes ?? SMALL_BODY);
  const invalid = options.invalid ?? new ApiError(400, "invalid_body");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw invalid;
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw invalid;
  return parsed.data;
}

/**
 * The time an answer may take. Measured on Amplify Gen 3 (2026-12-07): a response whose first byte
 * takes longer than about 25 seconds is cut off with a 504, although the function itself may run for
 * 60 seconds. Work that needs longer goes through streamJson.
 */
export const ANSWER_MS = 23_000;

/**
 * Long work behind a keep-alive stream.
 *
 * This sends headers and a space at once, a space every 5 seconds while the work runs, then the
 * JSON body. Leading whitespace is valid JSON. The HTTP status is always 200, so failures carry
 * `error` and `httpStatus` in the body instead. Check everything that is quick before calling this,
 * so those failures keep their real status.
 *
 * A caller that leaves does not stop the work: a photo job still reaches its end and can be read later.
 */
export function streamJson(name: string, work: () => Promise<unknown>): Response {
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let left = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(" "));
      timer = setInterval(() => controller.enqueue(encoder.encode(" ")), 5_000);
      void work()
        .catch((error: unknown) => {
          const { status, body } = failure(name, error, "unavailable");
          return { ...body, httpStatus: status };
        })
        .then((body) => {
          clearInterval(timer);
          if (left) return;
          controller.enqueue(encoder.encode(JSON.stringify(body)));
          controller.close();
        });
    },
    cancel() {
      left = true;
      clearInterval(timer);
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/json; charset=utf-8", "x-accel-buffering": "no", ...NO_STORE },
  });
}
