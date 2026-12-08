/**
 * Turns .xlsx bytes into the roster. Pure (no Next.js or server-only imports),
 * so the app and the `roster:import` command apply exactly the same checks:
 * sheet "List1", the header in row 2, and non-empty, unique IDs in column A.
 */
import ExcelJS from "exceljs";
import { HEADER_ROW, RosterDataError, parseRoster, validateHeader, type SheetRow } from "./parse.ts";
import type { StudentRoster } from "./types.ts";

export const SHEET_NAME = "List1";
/** Columns A–M; everything to the right is ignored. */
const LAST_COLUMN = 13;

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

export type ParsedWorkbook =
  | { status: "ok"; workbook: ExcelJS.Workbook; sheet: ExcelJS.Worksheet; roster: StudentRoster }
  | { status: "error"; message: string };

/** @param label how the source is named in error messages */
export async function parseWorkbook(data: Uint8Array, label: string): Promise<ParsedWorkbook> {
  const workbook = new ExcelJS.Workbook();
  try {
    // exceljs's declared Buffer type predates Node's generic Buffer<T>.
    await workbook.xlsx.load(data as unknown as ExcelJS.Buffer);
  } catch {
    return { status: "error", message: `${label} nije ispravan Excel (.xlsx) fajl.` };
  }

  const sheet = workbook.getWorksheet(SHEET_NAME);
  if (!sheet) return { status: "error", message: `U fajlu ${label} ne postoji list „${SHEET_NAME}”.` };

  const rows: SheetRow[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const cells: string[] = [];
    for (let column = 1; column <= LAST_COLUMN; column++) cells.push(cellText(row.getCell(column)));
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
