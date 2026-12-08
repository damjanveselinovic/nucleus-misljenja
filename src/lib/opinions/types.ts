/** Opinion types shared by server and client. */
import type { CategoryKey } from "../students/types";

export const MAX_OPINION_LENGTH = 5000;

/** The latest saved version of one opinion (period + student + category). */
export interface SavedOpinion {
  version: number;
  /** Bumped on every write; the client sends it back to detect conflicts. */
  revision: number;
  body: string;
  teacherName: string;
  createdAt: string;
  updatedAt: string;
}

export interface OpinionVersion {
  version: number;
  body: string;
  teacherName: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaveOpinionInput {
  studentId: string;
  category: CategoryKey;
  teacherKey: string;
  body: string;
  /** Revision the edit is based on; 0 when no opinion existed. */
  expectedRevision: number;
  /** Client-generated UUID for one edit session (one version). */
  editSession: string;
}

export type SaveOpinionResult =
  | { status: "saved"; opinion: SavedOpinion }
  | { status: "unchanged"; opinion: SavedOpinion }
  | { status: "conflict"; latest: SavedOpinion | null }
  | { status: "rejected"; message: string }
  | { status: "error"; message: string };

export type HistoryResult =
  | { status: "ok"; versions: OpinionVersion[] }
  | { status: "error"; message: string };

export type StudentOpinionsResult =
  | { status: "ok"; bodies: Partial<Record<CategoryKey, string>> }
  | { status: "error"; message: string };

export function opinionKey(studentId: string, category: CategoryKey): string {
  return `${studentId}:${category}`;
}

/** Canonical stored form: unified newlines, no leading/trailing whitespace. */
export function normalizeBody(body: string): string {
  return body.replace(/\r\n?/g, "\n").trim();
}
