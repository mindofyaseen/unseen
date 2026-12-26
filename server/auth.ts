import "server-only";
import { createHash } from "node:crypto";
import { createServerAuth, getSessionCookie } from "@aws-amplifygen3/auth-js/server";
import { query } from "./db";
import { ApiError } from "./errors";

export interface User {
  id: string;
  email?: string;
}

/** The auth library repeats a refused request for up to 30 seconds, longer than the platform waits for us. */
const WAIT_MS = 8_000;
/** A teacher's slider sends up to 10 requests a second, so a confirmed session is trusted this long. */
const KEEP_MS = 30_000;
const MAX_KEPT = 1_000;

/** Confirmed sessions by a hash of their token. Requests that arrive together share one check. */
const kept = new Map<string, { user: Promise<User | null>; until: number }>();

async function readUser(request: Request, baseUrl: string, publishableKey: string): Promise<User | null> {
  const deadline = AbortSignal.timeout(WAIT_MS);
  const auth = createServerAuth({
    baseUrl,
    publishableKey,
    cookies: request,
    fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline }),
  });
  const { data, error } = await auth.getUser();
  // 401 and 403 are answers: this session is not valid. Anything else says nothing about the user.
  if (error && error.status !== 401 && error.status !== 403) throw new ApiError(503, "unavailable", { retryAfter: 5, cause: error });
  const user = data?.user as User | null | undefined;
  return user?.id ? { id: user.id, email: user.email } : null;
}

/**
 * The signed-in user of a request, or null.
 *
 * The browser client keeps its session in a cookie on our own host (sessionStore: "cookie"), which
 * createServerAuth reads and validates with the backend. Never trust a user id sent in a body.
 * A session that was confirmed in the last 30 seconds is not asked again, so after a sign-out it can
 * still act that long on a warm server instance. `fresh` always asks and keeps nothing: for the data
 * export and the account's deletion.
 */
export async function currentUser(request: Request, { fresh = false } = {}): Promise<User | null> {
  const backend = process.env.AMPLIFY_BACKEND_URL;
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!backend || !publishableKey) throw new ApiError(503, "unavailable");
  const baseUrl = `${backend}/auth`;
  const token = getSessionCookie(request, { baseUrl });
  if (!token) return null;

  const key = createHash("sha256").update(token).digest("base64url");
  if (fresh) {
    kept.delete(key);
    return readUser(request, baseUrl, publishableKey);
  }
  const known = kept.get(key);
  if (known && known.until > Date.now()) return known.user;

  const entry = { user: readUser(request, baseUrl, publishableKey), until: Date.now() + KEEP_MS };
  kept.delete(key);
  if (kept.size >= MAX_KEPT) kept.delete(kept.keys().next().value!);
  kept.set(key, entry);
  // Only a signed-in answer is kept: "no" and a fault are asked again.
  const forget = () => void (kept.get(key) === entry && kept.delete(key));
  entry.user.then((user) => user ?? forget(), forget);
  return entry.user;
}

/** The signed-in user, or 401 `sign_in_required`. */
export async function requireUser(request: Request, options?: { fresh?: boolean }): Promise<User> {
  const user = await currentUser(request, options);
  if (!user) throw new ApiError(401, "sign_in_required");
  return user;
}

/** A signed-in user who saved a teacher profile, or 403 `teacher_profile_required`. */
export async function requireTeacher(request: Request): Promise<User> {
  const user = await requireUser(request);
  const { rows } = await query("select 1 from public.teachers where user_id = $1", [user.id]);
  if (!rows.length) throw new ApiError(403, "teacher_profile_required");
  return user;
}
