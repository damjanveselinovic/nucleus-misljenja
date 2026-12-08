/** Teacher notes to the administrator, shared by server and client. */

export const MAX_NOTE_BODY = 2000;

export interface TeacherNote {
  id: number;
  teacherName: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

export type SubmitNoteResult = { status: "ok" } | { status: "rejected"; message: string } | { status: "error"; message: string };

export type NotesListResult = { status: "ok"; notes: TeacherNote[]; unread: number } | { status: "error"; message: string };

export type UnreadCountResult = { status: "ok"; unread: number } | { status: "error"; message: string };
