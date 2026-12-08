// Applies pending SQL migrations from db/migrations in filename order.
// Usage: npm run db:migrate   (reads DATABASE_URL from .env.local)
// Safe to re-run: applied files are recorded in schema_migrations and skipped.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { connectionOptions } from "./connection-options.mjs";

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");
// Arbitrary constant so two concurrent runs cannot apply the same migration.
const LOCK_ID = 727_001;

async function main() {
  const client = new pg.Client(connectionOptions(process.env.DATABASE_URL));
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(`
      create table if not exists schema_migrations (
        name       text primary key,
        checksum   text not null,
        applied_at timestamptz not null default now()
      )`);

    const applied = new Map(
      (await client.query("select name, checksum from schema_migrations")).rows.map((r) => [r.name, r.checksum]),
    );
    const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();

    let count = 0;
    for (const file of files) {
      const sql = await readFile(path.join(migrationsDir, file), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      if (applied.has(file)) {
        if (applied.get(file) !== checksum) {
          throw new Error(`Migracija ${file} je izmenjena posle primene. Dodaj novu migraciju umesto izmene.`);
        }
        continue;
      }
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into schema_migrations (name, checksum) values ($1, $2)", [file, checksum]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw new Error(`Migracija ${file} nije uspela: ${error.message}`);
      }
      console.log(`✓ ${file}`);
      count++;
    }
    console.log(count ? `Primenjeno migracija: ${count}.` : "Baza je već ažurna, nema novih migracija.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
