"use client";
import { createClient } from "@aws-amplifygen3/backend-client-js";

/**
 * One backend client per page, created on first use in browser code only.
 * sessionStore "cookie" keeps the session in a cookie on our own host, so server routes can read it.
 * RLS applies to every from(...) call this client makes.
 */
let client: ReturnType<typeof createClient<any>> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any

export function backend() {
  client ??= createClient(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, {
    auth: { sessionStore: "cookie" },
  });
  return client;
}

/** A plain sentence for an auth or data error code. */
export function friendlyError(error: { code?: string; status?: number; message?: string } | null | undefined): string {
  if (!error) return "";
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "That email and password do not match.";
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "An account with that email already exists. Sign in instead.";
    case "PASSWORD_TOO_SHORT":
      return "The password is too short. Use at least 8 characters.";
    default:
      return error.status === 0 ? "Cannot reach the server. Check your connection." : "Something went wrong. Please try again.";
  }
}
