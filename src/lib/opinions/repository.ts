import "server-only";

import type { PoolClient } from "pg";
import { getPool } from "../db";
import type { CategoryKey } from "../students/types";
import { opinionKey, type OpinionVersion, type SavedOpinion, type SaveOpinionResult } from "./types";

interface VersionRow {
  version: number;
  revision?: number;
  body: string;
  teacher_name: string;
  teacher_key?: string;
  edit_session?: string;
  created_at: Date;
  updated_at: Date;
}

function toSaved(row: VersionRow & { revision: number }): SavedOpinion {
  return {
    version: row.version,
    revision: row.revision,
    body: row.body,
    teacherName: row.teacher_name,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const LATEST_SQL = `
  select o.revision, v.version, v.body, v.teacher_name, v.teacher_key, v.edit_session, v.created_at, v.updated_at
  from opinions o
  join opinion_versions v
    on v.period = o.period and v.student_id = o.student_id and v.category = o.category
   and v.version = o.current_version
  where o.period = $1 and o.student_id = $2 and o.category = $3`;

export interface CurrentOpinion {
  studentId: string;
  category: CategoryKey;
  opinion: SavedOpinion;
}

/**
 * Latest version of each opinion in a period (optionally for one student).
 * Older versions are never returned; they stay in opinion_versions.
 */
export async function listCurrentOpinions(period: string, studentId?: string): Promise<CurrentOpinion[]> {
  const { rows } = await getPool().query<VersionRow & { revision: number; student_id: string; category: CategoryKey }>(
    `select o.student_id, o.category, o.revision, v.version, v.body, v.teacher_name, v.created_at, v.updated_at
     from opinions o
     join opinion_versions v
       on v.period = o.period and v.student_id = o.student_id and v.category = o.category
      and v.version = o.current_version
     where o.period = $1 and ($2::text is null or o.student_id = $2)`,
    [period, studentId ?? null],
  );
  return rows.map((row) => ({ studentId: row.student_id, category: row.category, opinion: toSaved(row) }));
}

/** Latest version of every opinion in a period, keyed by `opinionKey()`. */
export async function loadCurrentOpinions(period: string): Promise<Record<string, SavedOpinion>> {
  const current = await listCurrentOpinions(period);
  return Object.fromEntries(current.map((c) => [opinionKey(c.studentId, c.category), c.opinion]));
}

export async function loadOpinionHistory(
  period: string,
  studentId: string,
  category: CategoryKey,
): Promise<OpinionVersion[]> {
  const { rows } = await getPool().query<VersionRow>(
    `select version, body, teacher_name, created_at, updated_at
     from opinion_versions
     where period = $1 and student_id = $2 and category = $3
     order by version desc`,
    [period, studentId, category],
  );
  return rows.map((row) => ({
    version: row.version,
    body: row.body,
    teacherName: row.teacher_name,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }));
}

export interface SaveCommand {
  period: string;
  studentId: string;
  category: CategoryKey;
  teacherKey: string;
  teacherName: string;
  /** Already normalized and non-empty. */
  body: string;
  expectedRevision: number;
  editSession: string;
}

/**
 * Compare-and-set write. Inside one transaction the head row is locked and
 * its revision must equal `expectedRevision`; otherwise nothing is written and
 * the caller gets the newer version. Each (period, student, category) has its
 * own head row, so different categories never block or conflict.
 *
 * - First write creates version 1.
 * - Same edit session (and teacher) as the latest version: refine it in place.
 * - Otherwise: append a new version; older versions stay untouched.
 * - Identical text: no write at all.
 */
export async function saveOpinion(cmd: SaveCommand): Promise<SaveOpinionResult> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const result = await saveInTransaction(client, cmd);
    await client.query(result.status === "saved" ? "commit" : "rollback");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function saveInTransaction(client: PoolClient, cmd: SaveCommand): Promise<SaveOpinionResult> {
  const key = [cmd.period, cmd.studentId, cmd.category];
  const head = await client.query<{ current_version: number; revision: number }>(
    `select current_version, revision from opinions
     where period = $1 and student_id = $2 and category = $3
     for update`,
    key,
  );

  if (head.rowCount === 0) {
    if (cmd.expectedRevision !== 0) return { status: "conflict", latest: null };
    // A concurrent first write makes this insert do nothing (it waits for the
    // other transaction, then sees the row), which we report as a conflict.
    const created = await client.query(
      `insert into opinions (period, student_id, category, current_version, revision)
       values ($1, $2, $3, 1, 1)
       on conflict do nothing
       returning revision`,
      key,
    );
    if (created.rowCount === 0) {
      return { status: "conflict", latest: await latest(client, key) };
    }
    const inserted = await client.query<VersionRow>(
      `insert into opinion_versions
         (period, student_id, category, version, body, teacher_key, teacher_name, edit_session)
       values ($1, $2, $3, 1, $4, $5, $6, $7)
       returning version, body, teacher_name, created_at, updated_at`,
      [...key, cmd.body, cmd.teacherKey, cmd.teacherName, cmd.editSession],
    );
    return { status: "saved", opinion: toSaved({ ...inserted.rows[0], revision: 1 }) };
  }

  const { revision } = head.rows[0];
  const currentRow = (await client.query<VersionRow>(LATEST_SQL, key)).rows[0];
  const current = toSaved({ ...currentRow, revision });
  if (revision !== cmd.expectedRevision) return { status: "conflict", latest: current };
  if (currentRow.body === cmd.body) return { status: "unchanged", opinion: current };

  const nextRevision = revision + 1;
  let written: VersionRow;
  if (currentRow.edit_session === cmd.editSession && currentRow.teacher_key === cmd.teacherKey) {
    written = (
      await client.query<VersionRow>(
        `update opinion_versions set body = $5, updated_at = now()
         where period = $1 and student_id = $2 and category = $3 and version = $4
         returning version, body, teacher_name, created_at, updated_at`,
        [...key, currentRow.version, cmd.body],
      )
    ).rows[0];
    await client.query(
      `update opinions set revision = $4, updated_at = now()
       where period = $1 and student_id = $2 and category = $3`,
      [...key, nextRevision],
    );
  } else {
    const nextVersion = currentRow.version + 1;
    written = (
      await client.query<VersionRow>(
        `insert into opinion_versions
           (period, student_id, category, version, body, teacher_key, teacher_name, edit_session)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning version, body, teacher_name, created_at, updated_at`,
        [...key, nextVersion, cmd.body, cmd.teacherKey, cmd.teacherName, cmd.editSession],
      )
    ).rows[0];
    await client.query(
      `update opinions set current_version = $4, revision = $5, updated_at = now()
       where period = $1 and student_id = $2 and category = $3`,
      [...key, nextVersion, nextRevision],
    );
  }
  return { status: "saved", opinion: toSaved({ ...written, revision: nextRevision }) };
}

async function latest(client: PoolClient, key: string[]): Promise<SavedOpinion | null> {
  const row = (await client.query<VersionRow & { revision: number }>(LATEST_SQL, key)).rows[0];
  return row ? toSaved(row) : null;
}
