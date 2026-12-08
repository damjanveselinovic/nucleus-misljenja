-- Notes from teachers to the administrator. Not tied to a student.
-- Kept per period (like roster reports), so test periods never mix with real notes.

create table teacher_notes (
  id           bigint      generated always as identity primary key,
  -- Client-generated UUID per submission: a retried request cannot create a duplicate.
  request_id   uuid        not null unique,
  period       text        not null check (period ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  -- The teacher name chosen in the form (validated against the roster).
  teacher_key  text        not null,
  teacher_name text        not null,
  body         text        not null check (length(btrim(body)) > 0 and length(body) <= 2000),
  created_at   timestamptz not null default now(),
  -- Set when the administrator opens the notes; null = unread.
  read_at      timestamptz
);

create index teacher_notes_period_created on teacher_notes (period, created_at desc, id desc);
create index teacher_notes_unread on teacher_notes (period) where read_at is null;
