import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { connection } from "next/server";
import { HEADER_ROW, RosterDataError, parseRoster, validateHeader, type SheetRow } from "./parse";
import type { RosterResult, StudentRoster } from "./types";

/** Source workbook (also the export template), kept outside `public/` and ignored by git. */
export const ROSTER_RELATIVE_PATH = "data/private/Misljenja dec 2026.xlsx";
const SHEET_NAME = "List1";
/** Columns A–M; everything to the right is ignored. */
const LAST_COLUMN = 13;

/**
 * Path of the workbook. `ROSTER_XLSX_PATH` (server env) can point to another
 * copy, e.g. a reordered test template; by default the private template.
 */
function rosterPath(): { absolute: string; display: string } {
  const override = process.env.ROSTER_XLSX_PATH?.trim();
  const display = override || ROSTER_RELATIVE_PATH;
  // turbopackIgnore: the workbook is runtime data, never part of the build output.
  return { absolute: path.resolve(/* turbopackIgnore: true */ process.cwd(), display), display };
}

export function cellText(cell: ExcelJS.Cell): string {
  const value = cell.value;
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString();
  if ("richText" in value) return value.richText.map((part) => part.text).join("");
  if ("result" in value) return value.result == null ? "" : String(value.result);
  if ("text" in value) return String(value.text);
  return cell.text ?? "";
}

export type RosterWorkbookResult =
  | { status: "ok"; workbook: ExcelJS.Workbook; sheet: ExcelJS.Worksheet; roster: StudentRoster }
  | Exclude<RosterResult, { status: "ok" }>;

/**
 * Reads the workbook from disk on every call (it is the source of truth and
 * may be replaced while the app runs). The file itself is never written; the
 * returned workbook is an in-memory copy, and the roster (IDs, row numbers)
 * comes from that same copy.
 */
export async function readRosterWorkbook(): Promise<RosterWorkbookResult> {
  // Never read the workbook at build time; always read it per request.
  await connection();
  const { absolute, display } = rosterPath();

  let buffer: Buffer;
  try {
    buffer = await readFile(/* turbopackIgnore: true */ absolute);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { status: "missing", relativePath: display };
    }
    throw error;
  }

  const workbook = new ExcelJS.Workbook();
  try {
    // exceljs's declared Buffer type predates Node's generic Buffer<T>.
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  } catch {
    return { status: "error", message: `Fajl ${display} nije ispravan Excel (.xlsx) fajl.` };
  }

  const sheet = workbook.getWorksheet(SHEET_NAME);
  if (!sheet) {
    return { status: "error", message: `U fajlu ${display} ne postoji list „${SHEET_NAME}”.` };
  }

  const rows: SheetRow[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const cells: string[] = [];
    for (let column = 1; column <= LAST_COLUMN; column++) {
      cells.push(cellText(row.getCell(column)));
    }
    rows.push({ rowNumber, cells });
  });

  const headerError = validateHeader(rows.find((r) => r.rowNumber === HEADER_ROW)?.cells ?? []);
  if (headerError) return { status: "error", message: headerError };

  try {
    return { status: "ok", workbook, sheet, roster: parseRoster(rows) };
  } catch (error) {
    if (error instanceof RosterDataError) return { status: "error", message: error.message };
    throw error;
  }
}

export async function loadRoster(): Promise<RosterResult> {
  const result = await readRosterWorkbook();
  return result.status === "ok" ? { status: "ok", roster: result.roster } : result;
}
