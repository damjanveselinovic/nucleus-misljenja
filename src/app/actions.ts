"use server";

import { requireSession } from "@/lib/auth/session";
import { getOpinionPeriod } from "@/lib/opinions/period";
import { listCurrentOpinions, loadOpinionHistory, saveOpinion } from "@/lib/opinions/repository";
import {
  MAX_OPINION_LENGTH,
  normalizeBody,
  type HistoryResult,
  type SaveOpinionResult,
  type StudentOpinionsResult,
} from "@/lib/opinions/types";
import { loadRoster } from "@/lib/students/load";
import { isCategory, isRecord, isShortString, isUuid } from "@/lib/validate";

// Server Actions are reachable by direct POST, so every input is untrusted.

export async function saveOpinionAction(input: unknown): Promise<SaveOpinionResult> {
  // Teachers and admin may write; the teacher-subject check below still applies.
  const auth = await requireSession();
  if (!auth.ok) return { status: "rejected", message: auth.message };
  if (
    !isRecord(input) ||
    !isShortString(input.studentId, 40) ||
    !isCategory(input.category) ||
    !isShortString(input.teacherKey, 200) ||
    typeof input.body !== "string" ||
    !Number.isSafeInteger(input.expectedRevision) ||
    (input.expectedRevision as number) < 0 ||
    !isUuid(input.editSession)
  ) {
    return { status: "rejected", message: "Neispravan zahtev." };
  }

  const body = normalizeBody(input.body);
  if (!body) return { status: "rejected", message: "Prazno mišljenje se ne čuva." };
  if (body.length > MAX_OPINION_LENGTH) {
    return { status: "rejected", message: `Mišljenje može imati najviše ${MAX_OPINION_LENGTH} znakova.` };
  }

  // The teacher must be assigned to this student for this category according
  // to the current sheet (column D confirms it and H/J/L names the teacher).
  const roster = await loadRoster();
  if (roster.status !== "ok") return { status: "error", message: "Spisak učenika trenutno nije dostupan." };
  const student = roster.roster.students.find((s) => s.id === input.studentId);
  const assignment = student?.assignments.find(
    (a) => a.category === input.category && a.teacherKey === input.teacherKey,
  );
  if (!student || !assignment) {
    return { status: "rejected", message: "Izabrani nastavnik po spisku ne predaje ovom učeniku ovu kategoriju." };
  }

  try {
    return await saveOpinion({
      period: getOpinionPeriod().id,
      studentId: student.id,
      category: assignment.category,
      teacherKey: assignment.teacherKey,
      teacherName: assignment.teacherName,
      body,
      expectedRevision: input.expectedRevision as number,
      editSession: input.editSession.toLowerCase(),
    });
  } catch (error) {
    console.error("[opinions] save failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "Čuvanje nije uspelo zbog greške baze." };
  }
}

/** Latest saved opinions of one student (by ID) for the active period. */
export async function getStudentOpinionsAction(input: unknown): Promise<StudentOpinionsResult> {
  // Teachers may read all opinions; only copying the parent message is admin-only (UI).
  const auth = await requireSession();
  if (!auth.ok) return { status: "error", message: auth.message };
  if (!isRecord(input) || !isShortString(input.studentId, 40)) {
    return { status: "error", message: "Neispravan zahtev." };
  }
  try {
    const current = await listCurrentOpinions(getOpinionPeriod().id, input.studentId);
    return {
      status: "ok",
      bodies: Object.fromEntries(current.map((c) => [c.category, c.opinion.body])),
    };
  } catch (error) {
    console.error("[opinions] student load failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "Mišljenja trenutno nisu dostupna. Pokušajte ponovo." };
  }
}

export async function getOpinionHistoryAction(input: unknown): Promise<HistoryResult> {
  const auth = await requireSession();
  if (!auth.ok) return { status: "error", message: auth.message };
  if (!isRecord(input) || !isShortString(input.studentId, 40) || !isCategory(input.category)) {
    return { status: "error", message: "Neispravan zahtev." };
  }
  try {
    const versions = await loadOpinionHistory(getOpinionPeriod().id, input.studentId, input.category);
    return { status: "ok", versions };
  } catch (error) {
    console.error("[opinions] history failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "Istorija trenutno nije dostupna." };
  }
}
