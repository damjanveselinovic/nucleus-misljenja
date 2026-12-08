// Shared by the app (src/lib/db.ts) and the migration script.
// Never log the connection string.

/**
 * Builds node-postgres options from DATABASE_URL.
 *
 * - `sslmode=require` is pinned to `verify-full`, which is what pg 8 already
 *   does (and silences pg's deprecation warning); pg 9 would weaken `require`.
 * - `channel_binding=require` (Neon default) is honored explicitly.
 *
 * @param {string | undefined} databaseUrl
 * @returns {import("pg").PoolConfig}
 */
export function connectionOptions(databaseUrl) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL nije podešen (očekuje se u .env.local).");
  }
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL nije ispravna PostgreSQL adresa.");
  }
  const sslmode = url.searchParams.get("sslmode");
  if (sslmode === "require" || sslmode === "prefer" || sslmode === "verify-ca") {
    url.searchParams.set("sslmode", "verify-full");
  }
  const channelBinding = url.searchParams.get("channel_binding") === "require";
  url.searchParams.delete("channel_binding");
  return { connectionString: url.toString(), enableChannelBinding: channelBinding };
}
