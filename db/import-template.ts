// Imports the private Excel template into the database (table roster_templates)
// and makes it the active one used when ROSTER_SOURCE=database.
//
//   npm run roster:import                      -> data/private/Misljenja dec 2026.xlsx
//   npm run roster:import -- "<putanja>.xlsx"  -> another file
//   npm run roster:import -- --provera         -> only validate, write nothing
//
// The file is validated with the same rules as the app (sheet "List1", header
// in row 2, non-empty unique IDs in column A) before anything is written.
// Only roster_templates is touched: opinions and roster reports stay as they are.
// Never prints DATABASE_URL.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { parseWorkbook } from "../src/lib/students/workbook.ts";
import { connectionOptions } from "./connection-options.mjs";

const DEFAULT_FILE = "data/private/Misljenja dec 2026.xlsx";
const MAX_BYTES = 10 * 1024 * 1024;

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes("--provera");
  const fileArg = args.find((a) => !a.startsWith("--"));
  const file = path.resolve(process.cwd(), fileArg ?? DEFAULT_FILE);
  const fileName = path.basename(file);

  let data: Buffer;
  try {
    data = await readFile(file);
  } catch {
    throw new Error(`Fajl nije pronađen: ${fileArg ?? DEFAULT_FILE}`);
  }
  if (data.length > MAX_BYTES) throw new Error("Fajl je veći od 10 MB.");

  const parsed = await parseWorkbook(data, fileName);
  if (parsed.status !== "ok") throw new Error(`Šablon nije ispravan: ${parsed.message}`);
  const { students, teachers, warnings } = parsed.roster;
  const sha256 = createHash("sha256").update(data).digest("hex");

  console.log(`✓ ${fileName}: zaglavlje ispravno, ${students.length} učenika, ID-jevi u koloni A popunjeni i jedinstveni, ${teachers.length} nastavnika.`);
  for (const warning of warnings) console.log(`  upozorenje: ${warning}`);
  if (checkOnly) {
    console.log("Samo provera (--provera): ništa nije upisano u bazu.");
    return;
  }

  const client = new pg.Client(connectionOptions(process.env.DATABASE_URL));
  await client.connect();
  try {
    await client.query("begin");
    // Serialize concurrent imports.
    await client.query("lock table roster_templates in share row exclusive mode");
    const active = await client.query<{ sha256: string }>("select sha256 from roster_templates where is_active");
    if (active.rows[0]?.sha256 === sha256) {
      await client.query("rollback");
      console.log("Isti šablon je već aktivan u bazi; ništa nije promenjeno.");
      return;
    }
    await client.query("update roster_templates set is_active = false where is_active");
    const inserted = await client.query<{ id: string }>(
      `insert into roster_templates (file_name, content, sha256, student_count, is_active)
       values ($1, $2, $3, $4, true) returning id`,
      [fileName, data, sha256, students.length],
    );
    await client.query("commit");
    console.log(`✓ Šablon je učitan u bazu i aktivan (zapis ${inserted.rows[0].id}, sha256 ${sha256.slice(0, 12)}…, ${data.length} B).`);
    console.log("  Mišljenja i prijave nisu menjani.");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
