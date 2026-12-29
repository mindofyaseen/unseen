import { route } from "@/server/http";
import { clearedCookie, ltiPlatforms, publicOrigin, readStateCookie, verifyLaunch } from "@/server/lti";
import { logLine } from "@/server/log";

export const maxDuration = 15;

// The cookie is cleared at once, so a launch can be used only once.
const HEADERS = { "cache-control": "no-store", "set-cookie": clearedCookie };

/** A page a student sees in their course, so it says what to do and never why. The reason is logged. */
function refuse(reason: string) {
  console.warn(logLine({ msg: "lti launch refused", reason }));
  return reason === "keys_unreachable"
    ? new Response("Your course page did not answer. Wait a minute, then open the lesson again from there.", { status: 503, headers: { ...HEADERS, "retry-after": "60" } })
    : new Response("This launch could not be checked. Open the lesson again from your course page.", { status: 400, headers: HEADERS });
}

/**
 * LTI 1.3 launch (ADR-041): checks the platform's signed id_token and the state and nonce from
 * the login step, then opens the lesson the teacher linked. Nothing from the token is stored or logged.
 */
export const POST = route("lti.launch", async (request) => {
  const form = await request.formData().catch(() => null);
  const idToken = form?.get("id_token");
  const cookie = readStateCookie(request);
  if (typeof idToken !== "string") return refuse("missing_token");
  if (!cookie || cookie.state !== form?.get("state")) return refuse("state_mismatch");

  const origin = publicOrigin(request);
  const result = await verifyLaunch(idToken, ltiPlatforms(), cookie.nonce, origin);
  if (!result.ok) return refuse(result.reason);
  return new Response(null, { status: 303, headers: { ...HEADERS, location: `${origin}${result.target}` } });
});
