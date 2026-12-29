import "server-only";
import pg from "pg";
import { createDatabaseConnector } from "@aws-amplifygen3/db-js";
import { ApiError } from "./errors";
import { logLine } from "./log";

/**
 * One shared node-postgres pool per server instance.
 *
 * Connects as amplify_admin through the branch's Postgres relay, so RLS does NOT filter these
 * queries. Every function that uses it must decide in code what the caller may see or change.
 * Browser code uses the Data API with the publishable key instead, where RLS applies.
 */
let poolPromise: Promise<pg.Pool> | undefined;

function getPool(): Promise<pg.Pool> {
  poolPromise ??= (async () => {
    const connector = createDatabaseConnector();
    const pool = new pg.Pool({
      ...(await connector.pgConfig()),
      // Server functions are short lived and the database has a per-branch connection limit.
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 8_000,
      // The database ends a slow query. If the connection itself is gone, only our own clock can.
      statement_timeout: 10_000,
      query_timeout: 12_000,
    });
    // An idle client died (for example the backend scaled down). The pool replaces it.
    pool.on("error", (error) => console.warn(logLine({ msg: "idle database connection lost", error: error.message })));
    return pool;
  })().catch((error: unknown) => {
    poolPromise = undefined; // let the next request retry instead of caching the failure
    throw error;
  });
  return poolPromise;
}

/** Runs one statement. Without a backend it answers 503 `unavailable`, so callers do not each check. */
export async function query<Row extends pg.QueryResultRow>(
  text: string,
  values: readonly unknown[] = [],
): Promise<pg.QueryResult<Row>> {
  if (!hasBackend()) throw new ApiError(503, "unavailable");
  const pool = await getPool();
  return pool.query<Row>(text, values as unknown[]);
}

/** True when the server is deployed with a backend (or runs under `local run`). */
export function hasBackend(): boolean {
  return Boolean(process.env.AMPLIFY_BACKEND_URL);
}
