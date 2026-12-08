/**
 * Shared data model for the student list. Safe to import from both server and
 * client code (no Node APIs here).
 */

/** Teaching categories a student can be assigned a teacher for. */
export type CategoryKey = "matematika" | "srpski" | "kombinovani";

/** Single-letter subject codes used in column D ("sluša"). */
export type SubjectCode = "M" | "S" | "H" | "I" | "G" | "B" | "F";

export interface CategoryConfig {
  key: CategoryKey;
  label: string;
  /** Subject codes in column D that confirm this category. */
  subjects: readonly SubjectCode[];
  /** Excel column holding the teacher name. */
  teacherColumn: string;
  /** Excel column reserved for the teacher's opinion (next phase). */
  opinionColumn: string;
}

export const CATEGORIES: readonly CategoryConfig[] = [
  {
    key: "matematika",
    label: "Matematika",
    subjects: ["M"],
    teacherColumn: "H",
    opinionColumn: "I",
  },
  {
    key: "srpski",
    label: "Srpski",
    subjects: ["S"],
    teacherColumn: "J",
    opinionColumn: "K",
  },
  {
    key: "kombinovani",
    label: "Kombinovani",
    subjects: ["H", "I", "G", "B", "F"],
    teacherColumn: "L",
    opinionColumn: "M",
  },
];

export const SUBJECT_LABELS: Record<SubjectCode, string> = {
  M: "Matematika",
  S: "Srpski",
  H: "Hemija",
  I: "Istorija",
  G: "Geografija",
  B: "Biologija",
  F: "Fizika",
};

/** A confirmed category for which a teacher is named in the sheet. */
export interface Assignment {
  category: CategoryKey;
  /** Subjects from column D that fall under this category. */
  subjects: SubjectCode[];
  /** Teacher name as written in the sheet (whitespace normalized). */
  teacherName: string;
  /** Identity key for the teacher, see `teacherKey()`. */
  teacherKey: string;
}

export interface Student {
  /** Stable student ID from column A ("broj"); validated non-empty and unique. */
  id: string;
  /** 1-based row number in the sheet as last read; used only for Excel export. */
  sourceRow: number;
  firstName: string;
  lastName: string;
  /** Column D as written in the sheet. */
  attendsRaw: string;
  /** Subjects confirmed by column D. Empty when D is blank or "/". */
  subjects: SubjectCode[];
  program: string;
  /** Column G as written (shown in the list; never rewritten). */
  group: string;
  /** Group codes recognised in column G, e.g. "N11N2" -> ["N11", "N2"]. */
  groups: string[];
  assignments: Assignment[];
  /** Categories confirmed by column D whose teacher is not assigned yet. */
  pendingCategories: CategoryKey[];
}

export interface Teacher {
  key: string;
  name: string;
  categories: CategoryKey[];
  studentCount: number;
}

export interface StudentRoster {
  students: Student[];
  teachers: Teacher[];
  /** Non-fatal data issues found while reading (shown in development). */
  warnings: string[];
}

export type RosterResult =
  | { status: "ok"; roster: StudentRoster }
  | { status: "missing"; message: string }
  | { status: "error"; message: string };
