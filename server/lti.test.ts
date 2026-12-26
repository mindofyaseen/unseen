import { describe, expect, it, vi } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";

vi.mock("server-only", () => ({}));
const { clearedCookie, findPlatform, ltiPlatforms, publicOrigin, readStateCookie, safeTarget, stateCookie, verifyLaunch } = await import("./lti");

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
      [`${C}target_link_uri`]: `${ORIGIN}/explore?preset=parabola`,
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
    expect(await verifyLaunch(await sign({}), [platform], "n1", ORIGIN, keys)).toEqual({ ok: true, target: "/explore?preset=parabola" });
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
    expect(safeTarget("https://evil.example/x", ORIGIN)).toBe("/learn");
    expect(safeTarget("//evil.example/x", ORIGIN)).toBe("/learn");
    expect(safeTarget(`${ORIGIN}/api/me`, ORIGIN)).toBe("/learn");
    expect(safeTarget("/surface", ORIGIN)).toBe("/surface");
  });

  it("reads registered platforms and ignores bad entries", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const plain = { issuer: "x", clientId: "y", authUrl: "http://plain", jwksUrl: "https://k.example" };
    // Text in place of a list would match any part of it.
    const text = { ...platform, issuer: "z", deploymentIds: "d1" };
    const list = ltiPlatforms(JSON.stringify([platform, plain, text]));
    expect(log.mock.calls.map(([line]) => JSON.parse(line as string).fields)).toEqual([["authUrl"], ["deploymentIds"]]);
    expect(list).toHaveLength(1);
    expect(findPlatform(list, platform.issuer, null)).toEqual(platform);
    expect(findPlatform(list, platform.issuer, "zzz")).toBeNull();
    expect(ltiPlatforms("not json")).toEqual([]);
    expect(ltiPlatforms("")).toEqual([]);
    log.mockRestore();
  });
});

describe("a refused launch says what kind of help it needs", () => {
  it("tells an old token and an unreachable platform from a forged one", async () => {
    const { keys, sign } = await setup();
    const old = await new Promise<string>((resolve) => {
      vi.useFakeTimers({ now: Date.now() - 3_600_000, toFake: ["Date"] });
      void sign({}).then(resolve);
    });
    vi.useRealTimers();
    expect(await verifyLaunch(old, [platform], "n1", ORIGIN, keys)).toEqual({ ok: false, reason: "expired" });
    const unreachable = () => () => Promise.reject(new TypeError("fetch failed"));
    expect(await verifyLaunch(await sign({}), [platform], "n1", ORIGIN, unreachable as never)).toEqual({ ok: false, reason: "keys_unreachable" });
  });
});

describe("the way back", () => {
  it("uses the address the visitor sees, not the one behind the proxy", () => {
    const at = (headers: Record<string, string>) => publicOrigin(new Request("http://10.0.0.5:3000/api/lti/login", { headers }));
    expect(at({ "x-forwarded-host": "unseen.example" })).toBe("https://unseen.example");
    expect(publicOrigin(new Request("http://localhost:3007/api/lti/login", { headers: { "x-forwarded-host": "localhost:3007" } }))).toBe("http://localhost:3007");
    expect(at({})).toBe("http://10.0.0.5:3000");
  });

  it("remembers the state and the nonce in a cookie only the server reads", () => {
    const cookie = stateCookie("st-1", "no_2");
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=None$/);
    expect(readStateCookie(new Request("https://x/", { headers: { cookie: `a=b; ${cookie.split(";")[0]}` } }))).toEqual({ state: "st-1", nonce: "no_2" });
    expect(readStateCookie(new Request("https://x/"))).toBeNull();
    expect(clearedCookie).toContain("Max-Age=0");
  });
});
