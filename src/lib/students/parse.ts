/**
 * Turns raw sheet rows into students and teacher assignments.
 *
 * Rules (sheet "List1"):
 * - Column D ("sluša") is the source of truth for what a student attends.
 * - A teacher link exists only when D confirms the category AND the matching
 *   teacher column (H/J/L) holds a name. Blank or "/" means "assigned later".
 * - Column E is ignored entirely.
 */
import { parseGroups } from "./groups.ts";
import { cleanText, foldText } from "./search.ts";
import {
  CATEGORIES,
  type Assignment,
  type CategoryKey,
  type Student,
  type StudentRoster,
  type SubjectCode,
  type Teacher,
} from "./types.ts";

export const HEADER_ROW = 2;
export const FIRST_DATA_ROW = 3;

/** Zero-based column indexes. */
const COL = {
  serial: 0, // A
  firstName: 1, // B
  lastName: 2, // C
  attends: 3, // D
  // E (index 4) is intentionally ignored.
  program: 5, // F
  group: 6, // G
} as const;

const TEACHER_COL: Record<CategoryKey, number> = {
  matematika: 7, // H
  srpski: 9, // J
  kombinovani: 11, // L
};

/** Expected (folded) header prefixes, used to detect a changed layout. */
const EXPECTED_HEADERS: [index: number, column: string, prefix: string][] = [
  [COL.firstName, "B", "ime"],
  [COL.lastName, "C", "prezime"],
  [COL.attends, "D", "slusa"],
  [COL.program, "F", "program"],
  [COL.group, "G", "grupa"],
  [TEACHER_COL.matematika, "H", "matematika"],
  [TEACHER_COL.srpski, "J", "srpski"],
  [TEACHER_COL.kombinovani, "L", "kombinovani"],
];

/** Known non-standard spellings of column D, keyed by folded/compact form. */
const ATTENDS_ALIASES: Record<string, string> = {
  MSJANH: "MSH",
};

const SUBJECT_CODES = new Set<string>(["M", "S", "H", "I", "G", "B", "F"]);

export interface SheetRow {
  /** 1-based row number in the sheet. */
  rowNumber: number;
  /** Cell texts, index 0 = column A. */
  cells: string[];
}

export function validateHeader(headerCells: string[]): string | null {
  const problems = EXPECTED_HEADERS.filter(
    ([index, , prefix]) => !foldText(headerCells[index] ?? "").startsWith(prefix),
  ).map(
    ([index, column, prefix]) =>
      `kolona ${column}: očekivano „${prefix}…”, pronađeno „${cleanText(headerCells[index] ?? "")}”`,
  );
  return problems.length
    ? `Zaglavlje u redu ${HEADER_ROW} ne odgovara očekivanom formatu (${problems.join("; ")}).`
    : null;
}

/**
 * Parses column D. Returns `null` when the value is not recognized, and an
 * empty list for blank or "/" (student attends, but nothing is confirmed).
 */
export function parseAttends(raw: string): SubjectCode[] | null {
  const compact = raw.replace(/\s+/g, "").toUpperCase();
  if (compact === "" || compact === "/") return [];
  const normalized = ATTENDS_ALIASES[compact] ?? compact;
  const codes: SubjectCode[] = [];
  for (const char of normalized) {
    if (!SUBJECT_CODES.has(char)) return null;
    if (!codes.includes(char as SubjectCode)) codes.push(char as SubjectCode);
  }
  return codes;
}

/** A teacher cell counts as assigned unless blank or "/". */
function teacherName(raw: string): string | null {
  const name = cleanText(raw);
  return name === "" || name === "/" ? null : name;
}

/** Same written name (ignoring case and extra spaces) = same teacher. */
export function teacherKey(name: string): string {
  return cleanText(name).normalize("NFC").toLocaleLowerCase("sr-Latn");
}

const collator = new Intl.Collator("sr-Latn", { sensitivity: "base" });

export function compareStudents(a: Student, b: Student): number {
  return (
    collator.compare(a.lastName, b.lastName) ||
    collator.compare(a.firstName, b.firstName) ||
    a.sourceRow - b.sourceRow
  );
}

/** Thrown when the sheet cannot be trusted, e.g. missing or duplicate IDs. */
export class RosterDataError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`Spisak učenika nije učitan: ${problems.join(" ")}`);
    this.problems = problems;
    this.name = "RosterDataError";
  }
}

const MAX_ID_LENGTH = 40;

export function parseRoster(rows: SheetRow[]): StudentRoster {
  const students: Student[] = [];
  const warnings: string[] = [];
  const idProblems: string[] = [];
  const rowById = new Map<string, number>();

  for (const { rowNumber, cells } of rows) {
    if (rowNumber < FIRST_DATA_ROW) continue;
    const cell = (index: number) => cleanText(cells[index] ?? "");

    const firstName = cell(COL.firstName);
    const lastName = cell(COL.lastName);
    if (!firstName && !lastName) continue; // blank or helper row
    if (!firstName || !lastName) {
      warnings.push(`Red ${rowNumber}: nedostaje ime ili prezime, red je preskočen.`);
      continue;
    }

    // Column A is the student's stable ID: opinions are linked to it, so
    // re-sorting rows in Excel cannot move an opinion to another student.
    const id = cell(COL.serial);
    if (!id) {
      idProblems.push(`Red ${rowNumber}: kolona A (ID učenika) je prazna.`);
    } else if (id.length > MAX_ID_LENGTH) {
      idProblems.push(`Red ${rowNumber}: ID učenika u koloni A je duži od ${MAX_ID_LENGTH} znakova.`);
    } else if (rowById.has(id)) {
      idProblems.push(`ID „${id}” iz kolone A se ponavlja u redovima ${rowById.get(id)} i ${rowNumber}.`);
    } else {
      rowById.set(id, rowNumber);
    }

    const attendsRaw = cell(COL.attends);
    let subjects = parseAttends(attendsRaw);
    if (subjects === null) {
      warnings.push(
        `Red ${rowNumber}: nepoznata vrednost u koloni D („${attendsRaw}”), predmeti nisu potvrđeni.`,
      );
      subjects = [];
    }

    const assignments: Assignment[] = [];
    const pendingCategories: CategoryKey[] = [];
    for (const category of CATEGORIES) {
      const categorySubjects = subjects.filter((s) => category.subjects.includes(s));
      if (categorySubjects.length === 0) continue;
      const name = teacherName(cells[TEACHER_COL[category.key]] ?? "");
      if (name) {
        assignments.push({
          category: category.key,
          subjects: categorySubjects,
          teacherName: name,
          teacherKey: teacherKey(name),
        });
      } else {
        pendingCategories.push(category.key);
      }
    }

    students.push({
      id,
      sourceRow: rowNumber,
      firstName,
      lastName,
      attendsRaw,
      subjects,
      program: cell(COL.program),
      group: cell(COL.group),
      groups: parseGroups(cell(COL.group)),
      assignments,
      pendingCategories,
    });
  }

  if (idProblems.length) throw new RosterDataError(idProblems);

  students.sort(compareStudents);
  return { students, teachers: collectTeachers(students), warnings };
}

function collectTeachers(students: Student[]): Teacher[] {
  const byKey = new Map<string, { name: string; categories: Set<CategoryKey>; students: Set<string> }>();
  for (const student of students) {
    for (const a of student.assignments) {
      let entry = byKey.get(a.teacherKey);
      if (!entry) {
        entry = { name: a.teacherName, categories: new Set(), students: new Set() };
        byKey.set(a.teacherKey, entry);
      }
      entry.categories.add(a.category);
      entry.students.add(student.id);
    }
  }
  const order = CATEGORIES.map((c) => c.key);
  return [...byKey.entries()]
    .map(([key, entry]) => ({
      key,
      name: entry.name,
      categories: order.filter((c) => entry.categories.has(c)),
      studentCount: entry.students.size,
    }))
    .sort((a, b) => collator.compare(a.name, b.name));
}
