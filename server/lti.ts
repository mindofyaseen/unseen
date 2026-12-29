import "server-only";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { logLine } from "./log";

/**
 * LTI 1.3 launch (ADR-041): a teacher adds Unseen to Moodle, Canvas, Blackboard, Schoology or
 * Brightspace as an external tool, and a student opens a lesson from the course page in one click.
 *
 * Only the core launch is supported: OIDC login, then a signed `id_token` checked against the
 * platform's public keys. Nothing from the token is stored: Unseen needs no account for students,
 * so the launch only proves the link came from a registered course and opens the lesson.
 */

const Platform = z.object({
  issuer: z.string().min(1),
  clientId: z.string().min(1),
  authUrl: z.url({ protocol: /^https$/ }),
  jwksUrl: z.url({ protocol: /^https$/ }),
  /** Allowed deployment ids; empty or missing allows any deployment of this client. */
  deploymentIds: z.array(z.string()).default([]),
});
export type LtiPlatform = z.infer<typeof Platform>;

/** Registered platforms from the `LTI_PLATFORMS` variable (a JSON array). Public values, not secrets. */
export function ltiPlatforms(raw = process.env.LTI_PLATFORMS): LtiPlatform[] {
  if (!raw) return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    list = null;
  }
  if (!Array.isArray(list)) {
    console.error(logLine({ msg: "LTI_PLATFORMS is not a JSON array" }));
    return [];
  }
  return list.flatMap((entry, index) => {
    const parsed = Platform.safeParse(entry);
    if (parsed.success) return [parsed.data];
    console.error(logLine({ msg: "LTI_PLATFORMS entry ignored", index, fields: parsed.error.issues.map((i) => i.path.join(".")) }));
    return [];
  });
}

export function findPlatform(platforms: LtiPlatform[], issuer: string | null, clientId: string | null): LtiPlatform | null {
  const matches = platforms.filter((p) => p.issuer === issuer);
  return (clientId ? matches.find((p) => p.clientId === clientId) : matches.length === 1 ? matches[0] : undefined) ?? null;
}

/** The address visitors use. A server behind a proxy can only read it from the headers: `request.url` may name an internal host. */
export function publicOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host || /^(localhost|127\.0\.0\.1)(:|$)/.test(host)) return url.origin;
  return `https://${host}`;
}

/**
 * Where a launch may send the student: a path on this site only, never another origin.
 * Anything else falls back to the lesson list.
 */
export function safeTarget(target: unknown, origin: string): string {
  const fallback = "/learn";
  if (typeof target !== "string" || !target) return fallback;
  try {
    const url = new URL(target, origin);
    if (url.origin !== origin || url.pathname.startsWith("/api/")) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

const CLAIM = "https://purl.imsglobal.org/spec/lti/claim/";
const keySets = new Map<string, JWTVerifyGetKey>();

function remoteKeys(jwksUrl: string): JWTVerifyGetKey {
  let keys = keySets.get(jwksUrl);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(jwksUrl), { timeoutDuration: 5_000, cooldownDuration: 60_000 });
    keySets.set(jwksUrl, keys);
  }
  return keys;
}

/** "keys_unreachable" is a fault that passes. Every other reason means the launch is not valid. */
export type LaunchRefusal =
  | "malformed_token"
  | "unknown_platform"
  | "nonce_mismatch"
  | "wrong_version"
  | "unsupported_message"
  | "unknown_deployment"
  | "expired"
  | "wrong_claims"
  | "bad_signature"
  | "keys_unreachable";
export type LaunchResult = { ok: true; target: string } | { ok: false; reason: LaunchRefusal };

/** Why the token library refused a token. Its errors carry a code; a failed network call has none. */
function refusal(error: unknown): LaunchRefusal {
  switch ((error as { code?: string }).code) {
    case "ERR_JWT_EXPIRED":
      return "expired";
    case "ERR_JWT_CLAIM_VALIDATION_FAILED":
      return "wrong_claims";
    case undefined:
    case "ERR_JOSE_GENERIC":
    case "ERR_JWKS_TIMEOUT":
    case "ERR_JWKS_INVALID":
      return "keys_unreachable";
    default:
      return "bad_signature";
  }
}

/** Check a launch `id_token`: signature, issuer, audience, expiry, nonce, version, message type and deployment. */
export async function verifyLaunch(
  idToken: string,
  platforms: LtiPlatform[],
  nonce: string,
  origin: string,
  keysFor: (p: LtiPlatform) => JWTVerifyGetKey = (p) => remoteKeys(p.jwksUrl),
): Promise<LaunchResult> {
  let issuer: unknown;
  let audience: unknown;
  try {
    const body = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as Record<string, unknown>;
    issuer = body.iss;
    audience = body.aud;
  } catch {
    return { ok: false, reason: "malformed_token" };
  }
  const audiences = Array.isArray(audience) ? audience : [audience];
  const platform = platforms.find((p) => p.issuer === issuer && audiences.includes(p.clientId));
  if (!platform) return { ok: false, reason: "unknown_platform" };
  try {
    const { payload } = await jwtVerify(idToken, keysFor(platform), {
      issuer: platform.issuer,
      audience: platform.clientId,
      algorithms: ["RS256"],
      clockTolerance: 60,
    });
    if (payload.nonce !== nonce) return { ok: false, reason: "nonce_mismatch" };
    if (payload[`${CLAIM}version`] !== "1.3.0") return { ok: false, reason: "wrong_version" };
    if (payload[`${CLAIM}message_type`] !== "LtiResourceLinkRequest") return { ok: false, reason: "unsupported_message" };
    const deployment = payload[`${CLAIM}deployment_id`];
    if (typeof deployment !== "string" || (platform.deploymentIds.length && !platform.deploymentIds.includes(deployment))) {
      return { ok: false, reason: "unknown_deployment" };
    }
    return { ok: true, target: safeTarget(payload[`${CLAIM}target_link_uri`], origin) };
  } catch (error) {
    return { ok: false, reason: refusal(error) };
  }
}

/* ---------------------------------------------------------------- the state between login and launch */

const COOKIE = "unseen_lti";
// SameSite=None: the platform posts the launch back from its own site.
const ATTRIBUTES = "Path=/api/lti; HttpOnly; Secure; SameSite=None";

export const stateCookie = (state: string, nonce: string) => `${COOKIE}=${state}.${nonce}; Max-Age=600; ${ATTRIBUTES}`;
export const clearedCookie = `${COOKIE}=; Max-Age=0; ${ATTRIBUTES}`;

export function readStateCookie(request: Request): { state: string; nonce: string } | null {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)\\.([\\w-]+)`).exec(request.headers.get("cookie") ?? "");
  return m ? { state: m[1]!, nonce: m[2]! } : null;
}
