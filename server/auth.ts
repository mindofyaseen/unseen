import "server-only";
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
