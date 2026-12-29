import { describe, expect, it } from "vitest";
import raw from "./services-50.json";
import { ACTORS, CONCEPTS, CatalogError, FAMILIES, LONG_DASH, byFamily, byId, catalog, counts, loadCatalog, search, unlocked } from "./catalog";

describe("cloud catalog", () => {
  it("holds exactly 50 services in six families of 9, 10, 9, 6, 8 and 8", () => {
    expect(catalog.services).toHaveLength(50);
    expect(counts().byFamily).toEqual({ compute: 9, storage: 10, network: 9, integration: 6, security: 8, ai_monitoring: 8 });
    expect(FAMILIES.reduce((a, f) => a + byFamily(f).length, 0)).toBe(50);
  });

  it("has unique ids, names and analogies", () => {
    const uniq = (xs: string[]) => new Set(xs.map((x) => x.toLowerCase())).size;
    expect(uniq(catalog.services.map((s) => s.id))).toBe(50);
    expect(uniq(catalog.services.map((s) => s.name))).toBe(50);
    expect(uniq(catalog.services.map((s) => s.analogy))).toBe(50);
  });

  it("unlocks 8, then 25, then all 50 services", () => {
    expect(counts().unlocked).toEqual({ 1: 8, 2: 25, 3: 50 });
    expect(unlocked(1).map((s) => s.id).sort()).toEqual(["amplify", "api-gateway", "dynamodb", "elasticache", "lambda", "s3", "sqs", "waf"]);
    expect(unlocked(1).map((s) => s.concept).sort()).toEqual(["api-door", "cache", "compute-worker", "database", "hosting", "queue", "security-wall", "storage"]);
  });

  it("resolves every link and block to a known concept or service", () => {
    const known = new Set<string>([...CONCEPTS, ...catalog.services.map((s) => s.id)]);
    for (const s of catalog.services) for (const ref of [...s.canConnectTo, ...s.blocked.map((b) => b.to)]) expect(known.has(ref), `${s.id} -> ${ref}`).toBe(true);
    for (const a of ACTORS) for (const ref of [...a.canConnectTo, ...a.blocked.map((b) => b.to)]) expect(known.has(ref), `${a.id} -> ${ref}`).toBe(true);
  });

  it("keeps every text free of long dashes and acronyms in analogies", () => {
    const text = JSON.stringify(raw);
    expect(LONG_DASH.test(text)).toBe(false);
    for (const s of catalog.services) expect(s.analogy, s.id).not.toMatch(/\b[A-Z]{2,}\b/);
  });

  it("finds a service by name, id or alias, ignoring case and spaces", () => {
    expect(search("dynamo db")[0]!.service.id).toBe("dynamodb");
    expect(search("API GATEWAY")[0]).toMatchObject({ matchedOn: "name", score: 100 });
    expect(search("route-53")[0]!.service.id).toBe("route-53");
    expect(search("redis")[0]!.service.id).toBe("elasticache");
    expect(search("kubernetes")[0]!.service.id).toBe("eks");
    expect(search("")).toEqual([]);
  });

  it("finds a service by the words of its analogy", () => {
    expect(search("token line")[0]).toMatchObject({ matchedOn: "analogy" });
    expect(search("token line")[0]!.service.id).toBe("sqs");
    expect(search("delivery rider")[0]!.service.id).toBe("lambda");
    expect(search("warehouse shelves")[0]!.service.id).toBe("s3");
  });

  it("refuses a broken catalog and lists every issue", () => {
    const bad = structuredClone(raw) as { services: { id: string; canConnectTo: string[] }[] };
    bad.services[1]!.id = bad.services[0]!.id;
    bad.services[2]!.canConnectTo = ["teleporter"];
    try {
      loadCatalog(bad);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(CatalogError);
      const issues = (e as CatalogError).issues.join("\n");
      expect(issues).toMatch(/duplicate id "ec2"/);
      expect(issues).toMatch(/unknown "teleporter"/);
    }
    expect(() => loadCatalog({ modelNote: "x", services: [] })).toThrow(CatalogError);
    expect(byId("lambda")!.latency.coldMs).toBe(1200);
  });
});
