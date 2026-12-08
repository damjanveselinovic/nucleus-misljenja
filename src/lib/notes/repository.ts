import "server-only";

import { getPool } from "../db";
import type { TeacherNote } from "./types";

interface NoteRow {
  id: string; // bigint arrives as string
  teacher_name: string;
  body: string;
  created_at: Date;
  read_at: Date | null;
}

const toNote = (r: NoteRow): TeacherNote => ({
  id: Number(r.id),
  teacherName: r.teacher_name,
  body: r.body,
  createdAt: r.created_at.toISOString(),
  readAt: r.read_at?.toISOString() ?? null,
});

/** A repeated request ID is ignored, so a retried submission never duplicates. */
export async function insertNote(n: {
  requestId: string;
  period: string;
  teacherKey: string;
  teacherName: string;
  body: string;
}): Promise<void> {
  await getPool().query(
    `insert into teacher_notes (request_id, period, teacher_key, teacher_name, body)
     values ($1, $2, $3, $4, $5)
     on conflict (request_id) do nothing`,
    [n.requestId, n.period, n.teacherKey, n.teacherName, n.body],
  );
}

/** All notes of the period, newest first. */
export async function listNotes(period: string): Promise<TeacherNote[]> {
  const { rows } = await getPool().query<NoteRow>(
    `select id, teacher_name, body, created_at, read_at from teacher_notes
     where period = $1 order by created_at desc, id desc`,
    [period],
  );
  return rows.map(toNote);
}

export async function countUnread(period: string): Promise<number> {
  const { rows } = await getPool().query<{ n: number }>(
    "select count(*)::int as n from teacher_notes where period = $1 and read_at is null",
    [period],
  );
  return rows[0].n;
}

/** Marks the given notes read (only those still unread keep their first read time). */
export async function markRead(period: string, ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await getPool().query(
    "update teacher_notes set read_at = now() where period = $1 and id = any($2::bigint[]) and read_at is null",
    [period, ids],
  );
}
