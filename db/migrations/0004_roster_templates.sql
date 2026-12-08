-- The private .xlsx template, stored in the database for hosting where the
-- local file is not available (ROSTER_SOURCE=database). Every import is kept;
-- exactly one row is active and used for both the student list and the export.
-- Importing a template never touches opinions or roster reports.

create table roster_templates (
  id            bigint      generated always as identity primary key,
  file_name     text        not null check (length(file_name) between 1 and 255),
  content       bytea       not null check (octet_length(content) between 1 and 10485760),
  sha256        text        not null check (sha256 ~ '^[0-9a-f]{64}$'),
  student_count integer     not null check (student_count > 0),
  imported_at   timestamptz not null default now(),
  is_active     boolean     not null default false
);

-- At most one active template.
create unique index roster_templates_one_active on roster_templates (is_active) where is_active;
