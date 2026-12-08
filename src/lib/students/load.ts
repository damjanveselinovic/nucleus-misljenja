import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import type ExcelJS from "exceljs";
import { connection } from "next/server";
import { getPool } from "../db";
import type { RosterResult, StudentRoster } from "./types";
import { parseWorkbook } from "./workbook";

export { cellText } from "./workbook";

/** Local template (default source), kept outside `public/` and ignored by git. */
export const ROSTER_RELATIVE_PATH = "data/private/Misljenja dec 2026.xlsx";

/**
 * Where the template comes from, chosen by the server env ROSTER_SOURCE:
 * - "file" (default): the local file, for development;
 * - "database": the active row of roster_templates (set on hosting, filled
 *   with `npm run roster:import`).
 * The student list and the export both read through `readRosterWorkbook`,
 * so they always use the same source.
 */
type RosterSource = "file" | "database";

function rosterSource(): RosterSource | null {
  const value = (process.env.ROSTER_SOURCE ?? "file").trim().toLowerCase();
  return value === "file" || value === "database" ? value : null;
}

/** `ROSTER_XLSX_PATH` (server env) can point to another local copy, e.g. a test template. */
function rosterPath(): { absolute: string; display: string } {
  const override = process.env.ROSTER_XLSX_PATH?.trim();
  const display = override || ROSTER_RELATIVE_PATH;
  // turbopackIgnore: the workbook is runtime data, never part of the build output.
  return { absolute: path.resolve(/* turbopackIgnore: true */ process.cwd(), display), display };
}

type TemplateBytes =
  | { status: "ok"; data: Uint8Array; label: string }
  | Exclude<RosterResult, { status: "ok" }>;

async function readTemplateBytes(): Promise<TemplateBytes> {
  const source = rosterSource();
  if (!source) {
    return { status: "error", message: "ROSTER_SOURCE mora biti „file” ili „database”." };
  }

  if (source === "database") {
    const { rows } = await getPool().query<{ content: Buffer; file_name: string }>(
      "select content, file_name from roster_templates where is_active",
    );
    if (!rows[0]) {
      return {
        status: "missing",
        message: "U bazi nema učitanog Excel šablona. Lokalno pokrenite „npm run roster:import” (koristi istu bazu).",
      };
    }
    return { status: "ok", data: rows[0].content, label: `${rows[0].file_name} (iz baze)` };
  }

  const { absolute, display } = rosterPath();
  try {
    return { status: "ok", data: await readFile(/* turbopackIgnore: true */ absolute), label: display };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return {
        status: "missing",
        message: `Za lokalni razvoj postavite fajl na putanju ${display} (u korenu projekta, list „List1”) i osvežite stranicu. Folder data/private/ se ne čuva u gitu.`,
      };
    }
    throw error;
  }
}

export type RosterWorkbookResult =
  | { status: "ok"; workbook: ExcelJS.Workbook; sheet: ExcelJS.Worksheet; roster: StudentRoster }
  | Exclude<RosterResult, { status: "ok" }>;

/**
 * Reads the template on every call (it may be replaced while the app runs).
 * The source itself is never written; the returned workbook is an in-memory
 * copy, and the roster (IDs, row numbers) comes from that same copy.
 */
export async function readRosterWorkbook(): Promise<RosterWorkbookResult> {
  // Never read the template at build time; always per request.
  await connection();
  const bytes = await readTemplateBytes();
  if (bytes.status !== "ok") return bytes;
  return parseWorkbook(bytes.data, bytes.label);
}

export async function loadRoster(): Promise<RosterResult> {
  // Outside the try: during the build this must stop prerendering, not be caught.
  await connection();
  try {
    const result = await readRosterWorkbook();
    return result.status === "ok" ? { status: "ok", roster: result.roster } : result;
  } catch (error) {
    // Never echo the error itself: database errors may describe the connection.
    console.error("[roster] load failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "Spisak učenika trenutno nije dostupan (šablon nije moguće pročitati). Pokušajte ponovo." };
  }
}
