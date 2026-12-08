-- Teacher reports about the roster: a student is missing from a teacher's
-- list ("nedostaje") or should not be on it ("visak"). A report is only a
-- request for review: it never changes the workbook, assignments or opinions.

create table roster_reports (
  id            bigint      generated always as identity primary key,
  -- Client-generated UUID per submission: a retried request cannot create a duplicate.
  request_id    uuid        not null unique,
  period        text        not null check (period ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  kind          text        not null check (kind in ('nedostaje', 'visak')),
  teacher_key   text        not null,
  teacher_name  text        not null,
  category      text        not null check (category in ('matematika', 'srpski', 'kombinovani')),
  -- Stable ID from column A; required for "visak", null for "nedostaje"
  -- (the student may not be in the workbook at all).
  student_id    text        check (length(student_id) between 1 and 40),
  first_name    text        not null check (length(btrim(first_name)) between 1 and 80),
  last_name     text        not null check (length(btrim(last_name)) between 1 and 80),
  student_group text        check (length(student_group) <= 20),
  note          text        check (length(note) <= 1000),
  status        text        not null default 'otvorena' check (status in ('otvorena', 'resena')),
  created_at    timestamptz not null default now(),
  resolved_at   timestamptz,
  check ((kind = 'visak') = (student_id is not null)),
  check ((status = 'resena') = (resolved_at is not null))
);

create index roster_reports_period_status on roster_reports (period, status, created_at desc);
