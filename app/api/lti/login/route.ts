import { randomBytes } from "node:crypto";
import { findPlatform, LTI_COOKIE, ltiPlatforms } from "@/server/lti";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

/**
 * LTI 1.3 third party initiated login (ADR-041). The course platform calls this with its issuer
 * and a login hint; Unseen answers with a redirect to the platform's authorization endpoint,
 * carrying a fresh state and nonce that are also kept in a short lived cookie.
 */
async function login(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const form = request.method === "POST" ? await request.formData() : null;
  const get = (name: string) => (form?.get(name) as string | null) ?? url.searchParams.get(name);
  const platform = findPlatform(ltiPlatforms(), get("iss"), get("client_id"));
  const loginHint = get("login_hint");
  if (!platform || !loginHint) return new Response("This course platform is not registered with Unseen.", { status: 400 });

  const state = randomBytes(24).toString("base64url");
  const nonce = randomBytes(24).toString("base64url");
  const auth = new URL(platform.authUrl);
  const params: Record<string, string | null> = {
    scope: "openid",
    response_type: "id_token",
    response_mode: "form_post",
    prompt: "none",
    client_id: platform.clientId,
    redirect_uri: `${url.origin}/api/lti/launch`,
    login_hint: loginHint,
    lti_message_hint: get("lti_message_hint"),
    state,
    nonce,
  };
  for (const [k, v] of Object.entries(params)) if (v) auth.searchParams.set(k, v);

  return new Response(null, {
    status: 302,
    headers: {
      location: auth.toString(),
      "cache-control": "no-store",
      // SameSite=None: the platform posts the launch back from its own site.
      "set-cookie": `${LTI_COOKIE}=${state}.${nonce}; Path=/api/lti; Max-Age=600; HttpOnly; Secure; SameSite=None`,
    },
  });
}

export const GET = login;
export const POST = login;
