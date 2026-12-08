"use server";

import { requireAdmin, requireSession } from "@/lib/auth/session";
import { getOpinionPeriod } from "@/lib/opinions/period";
import { insertReport, listReports, resolveReport } from "@/lib/reports/repository";
import {
  MAX_GROUP_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  type ReportListResult,
  type ResolveReportResult,
  type SubmitReportResult,
} from "@/lib/reports/types";
import { loadRoster } from "@/lib/students/load";
import { isCategory, isRecord, isShortString, isUuid } from "@/lib/validate";

// Server Actions are reachable by direct POST, so every input is untrusted.
// Reports are requests for review only: nothing here touches the workbook,
// assignments or opinions.

const clean = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
const cleanNote = (value: unknown) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "");

function logError(context: string, error: unknown) {
  // Never echo the error itself to the client: it may describe the connection.
  console.error(`[reports] ${context}:`, error instanceof Error ? error.message : error);
}

export async function submitReportAction(input: unknown): Promise<SubmitReportResult> {
  const auth = await requireSession();
  if (!auth.ok) return { status: "rejected", message: auth.message };
  if (
    !isRecord(input) ||
    !isUuid(input.requestId) ||
    !isShortString(input.teacherKey, 200) ||
    !isCategory(input.category) ||
    (input.kind !== "nedostaje" && input.kind !== "visak")
  ) {
    return { status: "rejected", message: "Neispravan zahtev." };
  }
  const note = cleanNote(input.note);
  if (note.length > MAX_NOTE_LENGTH) {
    return { status: "rejected", message: `Napomena može imati najviše ${MAX_NOTE_LENGTH} znakova.` };
  }

  const roster = await loadRoster();
  if (roster.status !== "ok") return { status: "error", message: "Spisak učenika trenutno nije dostupan." };

  // The reporting teacher must exist on the list and teach the chosen category.
  const teacher = roster.roster.teachers.find((t) => t.key === input.teacherKey);
  if (!teacher || !teacher.categories.includes(input.category)) {
    return { status: "rejected", message: "Izabrani nastavnik po spisku ne predaje tu kategoriju." };
  }

  const base = {
    requestId: input.requestId.toLowerCase(),
    period: getOpinionPeriod().id,
    teacherKey: teacher.key,
    teacherName: teacher.name,
    category: input.category,
    note: note || null,
  };

  let report;
  if (input.kind === "visak") {
    // Must be one of this teacher's students in this category; the student's
    // data comes from the workbook, not from the client.
    const student = isShortString(input.studentId, 40)
      ? roster.roster.students.find((s) => s.id === input.studentId)
      : undefined;
    const assigned = student?.assignments.some((a) => a.teacherKey === teacher.key && a.category === input.category);
    if (!student || !assigned) {
      return { status: "rejected", message: "Učenik nije na spisku ovog nastavnika za izabranu kategoriju." };
    }
    report = {
      ...base,
      kind: "visak" as const,
      studentId: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      group: student.group || null,
    };
  } else {
    // The student may not be in the workbook at all, so no lookup.
    const firstName = clean(input.firstName);
    const lastName = clean(input.lastName);
    const group = clean(input.group);
    if (!firstName || !lastName) return { status: "rejected", message: "Unesite ime i prezime učenika." };
    if (firstName.length > MAX_NAME_LENGTH || lastName.length > MAX_NAME_LENGTH) {
      return { status: "rejected", message: `Ime i prezime mogu imati najviše ${MAX_NAME_LENGTH} znakova.` };
    }
    if (group.length > MAX_GROUP_LENGTH) {
      return { status: "rejected", message: `Grupa može imati najviše ${MAX_GROUP_LENGTH} znakova.` };
    }
    report = { ...base, kind: "nedostaje" as const, studentId: null, firstName, lastName, group: group || null };
  }

  try {
    return { status: "ok", report: await insertReport(report) };
  } catch (error) {
    logError("submit failed", error);
    return { status: "error", message: "Prijava nije sačuvana zbog greške baze. Pokušajte ponovo." };
  }
}

export async function listReportsAction(): Promise<ReportListResult> {
  const auth = await requireAdmin();
  if (!auth.ok) return { status: "error", message: auth.message };
  try {
    return { status: "ok", reports: await listReports(getOpinionPeriod().id) };
  } catch (error) {
    logError("list failed", error);
    return { status: "error", message: "Prijave trenutno nisu dostupne." };
  }
}

export async function resolveReportAction(input: unknown): Promise<ResolveReportResult> {
  const auth = await requireAdmin();
  if (!auth.ok) return { status: "error", message: auth.message };
  if (!isRecord(input) || !Number.isSafeInteger(input.id) || (input.id as number) <= 0) {
    return { status: "error", message: "Neispravan zahtev." };
  }
  try {
    const report = await resolveReport(getOpinionPeriod().id, input.id as number);
    return report ? { status: "ok", report } : { status: "error", message: "Prijava nije pronađena." };
  } catch (error) {
    logError("resolve failed", error);
    return { status: "error", message: "Status nije promenjen zbog greške baze. Pokušajte ponovo." };
  }
}
