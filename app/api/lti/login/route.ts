import { randomBytes } from "node:crypto";
import { route } from "@/server/http";
import { findPlatform, ltiPlatforms, publicOrigin, stateCookie } from "@/server/lti";

export const maxDuration = 10;

/**
 * LTI 1.3 third party initiated login (ADR-041). The course platform calls this with its issuer
 * and a login hint; Unseen answers with a redirect to the platform's authorization endpoint,
 * carrying a fresh state and nonce that are also kept in a short lived cookie.
 */
const login = route("lti.login", async (request) => {
  const query = new URL(request.url).searchParams;
  const form = request.method === "POST" ? await request.formData().catch(() => null) : null;
  const get = (name: string) => {
    const sent = form?.get(name);
    return typeof sent === "string" ? sent : query.get(name);
  };
  const platform = findPlatform(ltiPlatforms(), get("iss"), get("client_id"));
  const loginHint = get("login_hint");
  if (!platform || !loginHint)
    return new Response("This course platform is not registered with Unseen.", {
      status: 400,
      headers: { "cache-control": "no-store" },
    });

  const state = randomBytes(24).toString("base64url");
  const nonce = randomBytes(24).toString("base64url");
  const auth = new URL(platform.authUrl);
  const params: Record<string, string | null> = {
    scope: "openid",
    response_type: "id_token",
    response_mode: "form_post",
    prompt: "none",
    client_id: platform.clientId,
    redirect_uri: `${publicOrigin(request)}/api/lti/launch`,
    login_hint: loginHint,
    lti_message_hint: get("lti_message_hint"),
    state,
    nonce,
  };
  for (const [name, value] of Object.entries(params)) if (value) auth.searchParams.set(name, value);

  return new Response(null, {
    status: 302,
    headers: { location: auth.toString(), "cache-control": "no-store", "set-cookie": stateCookie(state, nonce) },
  });
});

export const GET = login;
export const POST = login;
