import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const pools: { config: Record<string, unknown>; query: ReturnType<typeof vi.fn>; listeners: Record<string, (e: Error) => void> }[] = [];
vi.mock("pg", () => ({
  default: {
    Pool: class {
      listeners: Record<string, (e: Error) => void> = {};
      query = vi.fn(async () => ({ rows: [{ one: 1 }] }));
      constructor(public config: Record<string, unknown>) {
        pools.push(this);
      }
      on(name: string, fn: (e: Error) => void) {
        this.listeners[name] = fn;
      }
    },
  },
}));
const pgConfig = vi.fn(async () => ({ host: "relay" }));
vi.mock("@aws-amplifygen3/db-js", () => ({ createDatabaseConnector: () => ({ pgConfig }) }));

const load = async () => {
  vi.resetModules();
  return import("./db");
};

beforeEach(() => {
  pools.length = 0;
  pgConfig.mockClear();
  process.env.AMPLIFY_BACKEND_URL = "https://b.example";
});

describe("query", () => {
  it("says unavailable without a backend and opens no connection", async () => {
    delete process.env.AMPLIFY_BACKEND_URL;
    const db = await load();
    expect(db.hasBackend()).toBe(false);
    await expect(db.query("select 1")).rejects.toMatchObject({ status: 503, code: "unavailable" });
    expect(pgConfig).not.toHaveBeenCalled();
  });

  it("shares one pool whose waits all end", async () => {
    const db = await load();
    await Promise.all([db.query("select 1"), db.query("select 2", [5])]);
    expect(pools).toHaveLength(1);
    const { config, query } = pools[0]!;
    expect(config).toMatchObject({ host: "relay", max: 3 });
    // The database ends a slow statement first. The client ends the wait when the database is gone.
    expect(config.query_timeout).toBeGreaterThan(config.statement_timeout as number);
    expect(config.connectionTimeoutMillis).toBeGreaterThan(0);
    expect(query).toHaveBeenLastCalledWith("select 2", [5]);
  });

  it("tries again after a failed start, and survives an idle connection that dies", async () => {
    const db = await load();
    pgConfig.mockRejectedValueOnce(new Error("no token"));
    await expect(db.query("select 1")).rejects.toThrow("no token");
    await expect(db.query("select 1")).resolves.toMatchObject({ rows: [{ one: 1 }] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    pools[0]!.listeners.error!(new Error("gone"));
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
