import "server-only";
import { createHash } from "node:crypto";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";

/**
 * The signed-in user of a request, or null.
 *
 * The browser client keeps its session in a cookie on our own host (sessionStore: "cookie"),
 * which createServerAuth reads and validates with the backend. Never trust a user id sent in a body.
 */
export async function currentUser(request: Request): Promise<{ id: string; email?: string } | null> {
  const baseUrl = process.env.AMPLIFY_BACKEND_URL;
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!baseUrl || !publishableKey) return null;
  const auth = createServerAuth({ baseUrl: `${baseUrl}/auth`, publishableKey, cookies: request });
  const { data } = await auth.getUser();
  const user = data?.user as { id?: string; email?: string } | null | undefined;
  return user?.id ? { id: user.id, email: user.email } : null;
}

const CACHE_MS = 30_000;
const cache = new Map<string, { user: { id: string; email?: string }; until: number }>();

/**
 * currentUser with a 30 second in-memory cache per session cookie, for hot paths where every
 * millisecond counts (a teacher's slider sends up to 10 requests a second). Only signed-in
 * results are cached, keyed by a hash of the cookie header. Trade-off: after sign-out the old
 * session can still drive the class for up to 30 seconds on a warm server instance.
 */
export async function currentUserFast(request: Request): Promise<{ id: string; email?: string } | null> {
  const cookie = request.headers.get("cookie");
  if (!cookie) return null;
  const key = createHash("sha256").update(cookie).digest("hex");
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.until > now) return hit.user;
  const user = await currentUser(request);
  if (user) {
    if (cache.size > 500) cache.clear();
    cache.set(key, { user, until: now + CACHE_MS });
  }
  return user;
}
