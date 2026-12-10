import "server-only";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

/**
 * LTI 1.3 launch (ADR-041): a teacher adds Unseen to Moodle, Canvas, Blackboard, Schoology or
 * Brightspace as an external tool, and a student opens a lesson from the course page in one click.
 *
 * Only the core launch is supported: OIDC login, then a signed `id_token` checked against the
 * platform's public keys. Nothing from the token is stored: Unseen needs no account for students,
 * so the launch only proves the link came from a registered course and opens the lesson.
 */

export interface LtiPlatform {
  issuer: string;
  clientId: string;
  authUrl: string;
  jwksUrl: string;
  /** Allowed deployment ids; empty or missing allows any deployment of this client. */
  deploymentIds?: string[];
}

/** Registered platforms from the `LTI_PLATFORMS` variable (a JSON array). Public values, not secrets. */
export function ltiPlatforms(raw = process.env.LTI_PLATFORMS): LtiPlatform[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list.filter(
      (p): p is LtiPlatform =>
        !!p && typeof p === "object" && ["issuer", "clientId", "authUrl", "jwksUrl"].every((k) => typeof (p as Record<string, unknown>)[k] === "string" && (k === "issuer" || k === "clientId" || String((p as Record<string, unknown>)[k]).startsWith("https://"))),
    );
  } catch {
    return [];
  }
}

export function findPlatform(platforms: LtiPlatform[], issuer: string | null, clientId: string | null): LtiPlatform | null {
  const matches = platforms.filter((p) => p.issuer === issuer);
  return (clientId ? matches.find((p) => p.clientId === clientId) : matches.length === 1 ? matches[0] : undefined) ?? null;
}

/**
 * Where a launch may send the student: a path on this site only, never another origin.
 * Anything else falls back to the lesson list.
 */
export function safeTarget(target: unknown, origin: string): string {
  const fallback = "/reference";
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

export type LaunchResult = { ok: true; target: string } | { ok: false; reason: string };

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
    if (typeof deployment !== "string" || (platform.deploymentIds?.length && !platform.deploymentIds.includes(deployment))) {
      return { ok: false, reason: "unknown_deployment" };
    }
    return { ok: true, target: safeTarget(payload[`${CLAIM}target_link_uri`], origin) };
  } catch {
    return { ok: false, reason: "bad_signature" };
  }
}

export const LTI_COOKIE = "unseen_lti";
