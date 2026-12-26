/**
 * The teacher's server calls in one place: each answers `{ ok, data }` or `{ ok: false, error }`
 * with the reason in plain words (API_HANDOFF, HTTP API). Data API calls (`backend().from(...)`)
 * stay in the sections that own them.
 */

import { failureWords } from "@/components/ui/failures";

const WORDS: Record<string, string> = {
  sign_in_required:
    "Your sign-in has ended. Sign in again; nothing you typed is lost.",
  teacher_profile_required: "Save your teacher profile first, under Account.",
  rate_limited: "Too many changes in a short time. Try again {again}.",
  not_found: "That is not there any more. Refresh the list.",
  unknown_practice:
    "One of the tasks is not in the curriculum, or appears twice.",
  confirmation_required: "Type the phrase exactly as shown.",
  closed: "That is closed.",
  delete_failed:
    "Not everything could be deleted yet. Try again in a moment to delete the rest.",
};
const FALLBACK = "That did not work. Try again.";

export type Answer<T> =
  { ok: true; data: T } | { ok: false; error: string; status: number };

export async function call<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  body?: unknown,
): Promise<Answer<T>> {
  const res = await fetch(url, {
    method,
    headers:
      body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  }).catch(() => null);
  if (!res)
    return {
      ok: false,
      error: failureWords("unavailable", { fallback: FALLBACK }),
      status: 0,
    };
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    /** What is wrong with a task or an equation, already in words. */
    message?: string;
  };
  if (!res.ok)
    return {
      ok: false,
      error:
        data?.message ??
        failureWords(data?.error, {
          own: WORDS,
          retryAfter: res.headers.get("retry-after"),
          fallback: FALLBACK,
        }),
      status: res.status,
    };
  return { ok: true, data };
}

/** Test time with its extra share (ADR-034): 40 minutes plus 25% gives 50 minutes. */
export const totalMinutes = (minutes: number, extraPct: number) =>
  Math.round(minutes * (1 + extraPct / 100));
