/** Roster reports shared by server and client. */
import type { CategoryKey } from "../students/types";

export type ReportKind = "nedostaje" | "visak";
export type ReportStatus = "otvorena" | "resena";

export const REPORT_KIND_LABELS: Record<ReportKind, string> = {
  nedostaje: "Nedostaje na spisku",
  visak: "Višak na spisku",
};

export const MAX_NAME_LENGTH = 80;
export const MAX_GROUP_LENGTH = 20;
export const MAX_NOTE_LENGTH = 1000;

export interface RosterReport {
  id: number;
  kind: ReportKind;
  teacherName: string;
  category: CategoryKey;
  /** Column A ID; only for "visak". */
  studentId: string | null;
  firstName: string;
  lastName: string;
  group: string | null;
  note: string | null;
  status: ReportStatus;
  createdAt: string;
  resolvedAt: string | null;
}

interface ReportInputBase {
  /** Client UUID per submission; a retry with the same ID never duplicates. */
  requestId: string;
  teacherKey: string;
  category: CategoryKey;
  note: string;
}

export type SubmitReportInput =
  | (ReportInputBase & { kind: "nedostaje"; firstName: string; lastName: string; group: string })
  | (ReportInputBase & { kind: "visak"; studentId: string });

export type SubmitReportResult =
  | { status: "ok"; report: RosterReport }
  | { status: "rejected"; message: string }
  | { status: "error"; message: string };

export type ReportListResult = { status: "ok"; reports: RosterReport[] } | { status: "error"; message: string };

export type ResolveReportResult = { status: "ok"; report: RosterReport } | { status: "error"; message: string };

export function countOpen(reports: RosterReport[]): number {
  return reports.filter((r) => r.status === "otvorena").length;
}

/** Open reports first, newest first within each status (same order as the server). */
export function sortReports(reports: RosterReport[]): RosterReport[] {
  return [...reports].sort(
    (a, b) =>
      Number(b.status === "otvorena") - Number(a.status === "otvorena") ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id - a.id,
  );
}
