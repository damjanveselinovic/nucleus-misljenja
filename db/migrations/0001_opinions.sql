-- Opinions are identified by (period, student_id, category).
-- `opinions` is the head row per opinion and the concurrency guard:
--   current_version  latest version number in opinion_versions
--   revision         bumped on every write; clients must send the revision they
--                    based their edit on, so concurrent writes cannot silently
--                    overwrite each other.
-- `opinion_versions` keeps every version (one per edit session). Autosaves
-- within the same edit session refine that session's version.

create table opinions (
  period          text        not null check (period ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  student_id      text        not null check (length(student_id) between 1 and 40),
  category        text        not null check (category in ('matematika', 'srpski', 'kombinovani')),
  current_version integer     not null check (current_version > 0),
  revision        integer     not null check (revision > 0),
  updated_at      timestamptz not null default now(),
  primary key (period, student_id, category)
);

create table opinion_versions (
  period       text        not null,
  student_id   text        not null,
  category     text        not null,
  version      integer     not null check (version > 0),
  body         text        not null check (length(btrim(body)) > 0 and length(body) <= 5000),
  teacher_key  text        not null,
  teacher_name text        not null,
  edit_session uuid        not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (period, student_id, category, version),
  foreign key (period, student_id, category)
    references opinions (period, student_id, category) on delete cascade
);
