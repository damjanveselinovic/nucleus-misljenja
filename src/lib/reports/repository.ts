import "server-only";

import { getPool } from "../db";
import type { CategoryKey } from "../students/types";
import type { ReportKind, ReportStatus, RosterReport } from "./types";

interface ReportRow {
  id: string; // bigint arrives as string
  kind: ReportKind;
  teacher_name: string;
  category: CategoryKey;
  student_id: string | null;
  first_name: string;
  last_name: string;
  student_group: string | null;
  note: string | null;
  status: ReportStatus;
  created_at: Date;
  resolved_at: Date | null;
}

const COLUMNS = `id, kind, teacher_name, category, student_id, first_name, last_name,
  student_group, note, status, created_at, resolved_at`;

function toReport(row: ReportRow): RosterReport {
  return {
    id: Number(row.id),
    kind: row.kind,
    teacherName: row.teacher_name,
    category: row.category,
    studentId: row.student_id,
    firstName: row.first_name,
    lastName: row.last_name,
    group: row.student_group,
    note: row.note,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    resolvedAt: row.resolved_at?.toISOString() ?? null,
  };
}

/** All reports of a period: open first, newest first within each status. */
export async function listReports(period: string): Promise<RosterReport[]> {
  const { rows } = await getPool().query<ReportRow>(
    `select ${COLUMNS} from roster_reports
     where period = $1
     order by (status = 'otvorena') desc, created_at desc, id desc`,
    [period],
  );
  return rows.map(toReport);
}

export interface NewReport {
  requestId: string;
  period: string;
  kind: ReportKind;
  teacherKey: string;
  teacherName: string;
  category: CategoryKey;
  studentId: string | null;
  firstName: string;
  lastName: string;
  group: string | null;
  note: string | null;
}

/**
 * Inserts a report. A repeated request ID returns the report stored by the
 * first request instead of creating a duplicate. Touches no other table.
 */
export async function insertReport(r: NewReport): Promise<RosterReport> {
  const pool = getPool();
  const inserted = await pool.query<ReportRow>(
    `insert into roster_reports
       (request_id, period, kind, teacher_key, teacher_name, category, student_id,
        first_name, last_name, student_group, note)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     on conflict (request_id) do nothing
     returning ${COLUMNS}`,
    [r.requestId, r.period, r.kind, r.teacherKey, r.teacherName, r.category, r.studentId,
      r.firstName, r.lastName, r.group, r.note],
  );
  if (inserted.rows[0]) return toReport(inserted.rows[0]);
  const existing = await pool.query<ReportRow>(
    `select ${COLUMNS} from roster_reports where request_id = $1 and period = $2`,
    [r.requestId, r.period],
  );
  if (!existing.rows[0]) throw new Error("request_id already used for a different report");
  return toReport(existing.rows[0]);
}

/** Marks a report resolved (idempotent). It stays in the list as history. */
export async function resolveReport(period: string, id: number): Promise<RosterReport | null> {
  const { rows } = await getPool().query<ReportRow>(
    `update roster_reports
        set status = 'resena', resolved_at = coalesce(resolved_at, now())
      where period = $1 and id = $2
      returning ${COLUMNS}`,
    [period, id],
  );
  return rows[0] ? toReport(rows[0]) : null;
}
