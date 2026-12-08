import "server-only";

import { Pool } from "pg";
import { connectionOptions } from "../../db/connection-options.mjs";

const globalForDb = globalThis as typeof globalThis & { __nukleusPool?: Pool };

/**
 * Shared connection pool. Created lazily so pages still render (without
 * opinions) when DATABASE_URL is missing; reused across dev hot reloads.
 */
export function getPool(): Pool {
  if (!globalForDb.__nukleusPool) {
    const pool = new Pool({ ...connectionOptions(process.env.DATABASE_URL), max: 5, idleTimeoutMillis: 30_000 });
    // Idle-client errors (e.g. Neon closing idle connections) must not crash the server.
    pool.on("error", (error) => console.error("[db] idle client error:", error.message));
    globalForDb.__nukleusPool = pool;
  }
  return globalForDb.__nukleusPool;
}
