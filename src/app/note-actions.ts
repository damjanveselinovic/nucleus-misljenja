"use server";

import { requireAdmin, requireSession } from "@/lib/auth/session";
import { countUnread, insertNote, listNotes, markRead } from "@/lib/notes/repository";
import { MAX_NOTE_BODY, type NotesListResult, type SubmitNoteResult, type UnreadCountResult } from "@/lib/notes/types";
import { getOpinionPeriod } from "@/lib/opinions/period";
import { loadRoster } from "@/lib/students/load";
import { isRecord, isShortString, isUuid } from "@/lib/validate";

// Server Actions are reachable by direct POST, so every input is untrusted.

function logError(context: string, error: unknown) {
  // Never echo the error itself to the client: it may describe the connection.
  console.error(`[notes] ${context}:`, error instanceof Error ? error.message : error);
}

/** Teachers only: a valid teacher session and a name from the current roster. */
export async function submitNoteAction(input: unknown): Promise<SubmitNoteResult> {
  const auth = await requireSession();
  if (!auth.ok) return { status: "rejected", message: auth.message };
  if (auth.session.role !== "teacher") {
    return { status: "rejected", message: "Napomene šalju nastavnici." };
  }
  if (!isRecord(input) || !isUuid(input.requestId) || !isShortString(input.teacherKey, 200) || typeof input.body !== "string") {
    return { status: "rejected", message: "Neispravan zahtev." };
  }
  const body = input.body.replace(/\r\n?/g, "\n").trim();
  if (!body) return { status: "rejected", message: "Unesite napomenu." };
  if (body.length > MAX_NOTE_BODY) {
    return { status: "rejected", message: `Napomena može imati najviše ${MAX_NOTE_BODY} znakova.` };
  }

  const roster = await loadRoster();
  if (roster.status !== "ok") return { status: "error", message: "Spisak nastavnika trenutno nije dostupan." };
  const teacher = roster.roster.teachers.find((t) => t.key === input.teacherKey);
  if (!teacher) return { status: "rejected", message: "Izaberite ime sa spiska nastavnika." };

  try {
    await insertNote({
      requestId: input.requestId.toLowerCase(),
      period: getOpinionPeriod().id,
      teacherKey: teacher.key,
      teacherName: teacher.name,
      body,
    });
    return { status: "ok" };
  } catch (error) {
    logError("submit failed", error);
    return { status: "error", message: "Napomena nije sačuvana zbog greške baze. Pokušajte ponovo." };
  }
}

/** Admin only: number of unread notes. */
export async function unreadNotesAction(): Promise<UnreadCountResult> {
  const auth = await requireAdmin();
  if (!auth.ok) return { status: "error", message: auth.message };
  try {
    return { status: "ok", unread: await countUnread(getOpinionPeriod().id) };
  } catch (error) {
    logError("count failed", error);
    return { status: "error", message: "Broj napomena trenutno nije dostupan." };
  }
}

/**
 * Admin only: all notes, newest first. With `markRead`, the notes the admin is
 * now looking at become read; the returned list still shows their previous
 * state, so the overview can highlight what was new.
 */
export async function listNotesAction(input: unknown): Promise<NotesListResult> {
  const auth = await requireAdmin();
  if (!auth.ok) return { status: "error", message: auth.message };
  const mark = isRecord(input) && input.markRead === true;
  try {
    const period = getOpinionPeriod().id;
    const notes = await listNotes(period);
    if (mark) await markRead(period, notes.filter((n) => !n.readAt).map((n) => n.id));
    return { status: "ok", notes, unread: await countUnread(period) };
  } catch (error) {
    logError("list failed", error);
    return { status: "error", message: "Napomene trenutno nisu dostupne." };
  }
}
