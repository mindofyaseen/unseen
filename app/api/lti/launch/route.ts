import { LTI_COOKIE, ltiPlatforms, verifyLaunch } from "@/server/lti";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const clearCookie = `${LTI_COOKIE}=; Path=/api/lti; Max-Age=0; HttpOnly; Secure; SameSite=None`;

/**
 * LTI 1.3 launch (ADR-041): checks the platform's signed id_token and the state and nonce from
 * the login step, then opens the lesson the teacher linked. The cookie is cleared at once, so a
 * token can be used only once. Nothing from the token is stored or logged.
 */
export async function POST(request: Request): Promise<Response> {
  const origin = new URL(request.url).origin;
  const form = await request.formData();
  const idToken = form.get("id_token");
  const state = form.get("state");
  const cookie = /(?:^|;\s*)unseen_lti=([\w-]+)\.([\w-]+)/.exec(request.headers.get("cookie") ?? "");
  const fail = (reason: string) => {
    console.warn(JSON.stringify({ msg: "lti launch refused", reason }));
    return new Response("This launch could not be checked. Open the lesson again from your course page.", {
      status: 400,
      headers: { "set-cookie": clearCookie, "cache-control": "no-store" },
    });
  };
  if (typeof idToken !== "string" || typeof state !== "string") return fail("missing_fields");
  if (!cookie || cookie[1] !== state) return fail("state_mismatch");

  const result = await verifyLaunch(idToken, ltiPlatforms(), cookie[2]!, origin);
  if (!result.ok) return fail(result.reason);
  return new Response(null, {
    status: 303,
    headers: { location: `${origin}${result.target}`, "set-cookie": clearCookie, "cache-control": "no-store" },
  });
}
