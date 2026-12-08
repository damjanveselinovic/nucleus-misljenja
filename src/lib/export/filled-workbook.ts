import "server-only";

import { exportFileName, type OpinionPeriod } from "../opinions/period";
import { listCurrentOpinions } from "../opinions/repository";
import { normalizeBody } from "../opinions/types";
import { cellText, readRosterWorkbook } from "../students/load";
import { CATEGORIES, type CategoryKey } from "../students/types";

const OPINION_COLUMN = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.opinionColumn])) as Record<
  CategoryKey,
  string
>;

/** A template cell holding only this is a placeholder, not an opinion. */
const PLACEHOLDER = "/";

export type FilledWorkbookResult =
  | { status: "ok"; fileName: string; data: Uint8Array<ArrayBuffer>; written: number }
  | { status: "unavailable"; message: string }
  | { status: "invalid"; message: string; problems: string[] };

/**
 * Builds a filled copy of the template for one period:
 * - reads the template fresh from disk (the file itself is never written),
 * - takes the latest saved version of every opinion from the database,
 * - finds each opinion's row by the student ID in column A of *this* template,
 * - writes math → I, Serbian → K, combined → M as plain text.
 *
 * Every opinion is validated before anything is written. If one cannot be
 * placed reliably, or would replace a different opinion already present in the
 * template, no file is produced and all problems are reported.
 */
export async function buildFilledWorkbook(period: OpinionPeriod): Promise<FilledWorkbookResult> {
  const [template, opinions] = await Promise.all([readRosterWorkbook(), listCurrentOpinions(period.id)]);

  if (template.status === "missing") {
    return { status: "unavailable", message: `Excel šablon nije pronađen (${template.relativePath}).` };
  }
  if (template.status === "error") return { status: "unavailable", message: template.message };

  const { workbook, sheet, roster } = template;
  const studentsById = new Map(roster.students.map((s) => [s.id, s]));
  const problems: string[] = [];
  const writes: { address: string; body: string }[] = [];

  for (const { studentId, category, opinion } of opinions) {
    const label = CATEGORIES.find((c) => c.key === category)?.label ?? category;
    const student = studentsById.get(studentId);
    if (!student) {
      problems.push(`Mišljenje (${label}) za učenika sa ID „${studentId}” nema odgovarajući red u šablonu (kolona A).`);
      continue;
    }
    const body = normalizeBody(opinion.body);
    const address = `${OPINION_COLUMN[category]}${student.sourceRow}`;
    const existing = normalizeBody(cellText(sheet.getCell(address)));
    if (existing && existing !== PLACEHOLDER && existing !== body) {
      problems.push(
        `Ćelija ${address} (${student.firstName} ${student.lastName}, ID ${student.id}, ${label}) u šablonu već sadrži drugačije mišljenje.`,
      );
      continue;
    }
    writes.push({ address, body });
  }

  if (problems.length) {
    return {
      status: "invalid",
      message: "Tabela nije napravljena: neka mišljenja ne mogu pouzdano da se upišu u šablon.",
      problems,
    };
  }

  for (const { address, body } of writes) {
    const cell = sheet.getCell(address);
    cell.value = body; // plain string; "\n" stays a line break inside the cell
    if (body.includes("\n") && !cell.alignment?.wrapText) {
      // Line breaks only show with wrapping. Assign a new style object:
      // exceljs may share style objects between cells.
      cell.style = { ...cell.style, alignment: { ...cell.style.alignment, wrapText: true } };
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    status: "ok",
    fileName: exportFileName(period.id),
    // Copy the bytes: a Node Buffer may be a view into a larger shared pool.
    data: Uint8Array.from(buffer as unknown as Uint8Array),
    written: writes.length,
  };
}
