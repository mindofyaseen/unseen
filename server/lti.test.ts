import { describe, expect, it, vi } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";

vi.mock("server-only", () => ({}));
const { findPlatform, ltiPlatforms, safeTarget, verifyLaunch } = await import("./lti");

const ORIGIN = "https://unseen.example";
const C = "https://purl.imsglobal.org/spec/lti/claim/";
const platform = { issuer: "https://lms.example", clientId: "abc", authUrl: "https://lms.example/auth", jwksUrl: "https://lms.example/jwks", deploymentIds: ["d1"] };

async function setup() {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  const keys = () => createLocalJWKSet({ keys: [jwk] });
  const sign = (claims: Record<string, unknown>, iss = platform.issuer) =>
    new SignJWT({
      nonce: "n1",
      [`${C}version`]: "1.3.0",
      [`${C}message_type`]: "LtiResourceLinkRequest",
      [`${C}deployment_id`]: "d1",
      [`${C}target_link_uri`]: `${ORIGIN}/reference/explore?preset=parabola`,
      ...claims,
    })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(iss)
      .setAudience("abc")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
  return { keys, sign };
}

describe("LTI launch (ADR-041)", () => {
  it("accepts a signed launch and opens the linked lesson", async () => {
    const { keys, sign } = await setup();
    expect(await verifyLaunch(await sign({}), [platform], "n1", ORIGIN, keys)).toEqual({ ok: true, target: "/reference/explore?preset=parabola" });
  });

  it.each([
    ["nonce_mismatch", { nonce: "other" }],
    ["unknown_deployment", { [`${C}deployment_id`]: "d2" }],
    ["unsupported_message", { [`${C}message_type`]: "LtiDeepLinkingRequest" }],
    ["wrong_version", { [`${C}version`]: "1.1" }],
  ])("refuses %s", async (reason, claims) => {
    const { keys, sign } = await setup();
    expect(await verifyLaunch(await sign(claims), [platform], "n1", ORIGIN, keys)).toEqual({ ok: false, reason });
  });

  it("refuses a token signed by another key or from an unknown issuer", async () => {
    const { sign } = await setup();
    const other = await setup();
    expect(await verifyLaunch(await sign({}), [platform], "n1", ORIGIN, other.keys)).toEqual({ ok: false, reason: "bad_signature" });
    expect(await verifyLaunch(await sign({}, "https://evil.example"), [platform], "n1", ORIGIN, other.keys)).toEqual({ ok: false, reason: "unknown_platform" });
    expect(await verifyLaunch("not.a.token", [platform], "n1", ORIGIN, other.keys)).toMatchObject({ ok: false });
  });

  it("only ever sends the student to a page on this site", () => {
    expect(safeTarget("https://evil.example/x", ORIGIN)).toBe("/reference");
    expect(safeTarget("//evil.example/x", ORIGIN)).toBe("/reference");
    expect(safeTarget(`${ORIGIN}/api/me`, ORIGIN)).toBe("/reference");
    expect(safeTarget("/reference/surface", ORIGIN)).toBe("/reference/surface");
  });

  it("reads registered platforms and ignores bad entries", () => {
    const list = ltiPlatforms(JSON.stringify([platform, { issuer: "x", clientId: "y", authUrl: "http://plain", jwksUrl: "https://k" }]));
    expect(list).toHaveLength(1);
    expect(findPlatform(list, platform.issuer, null)).toEqual(platform);
    expect(findPlatform(list, platform.issuer, "zzz")).toBeNull();
    expect(ltiPlatforms("not json")).toEqual([]);
  });
});
