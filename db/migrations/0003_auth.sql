-- Access-code login: server-side sessions and failed-attempt tracking.

-- The cookie holds a random token; only its SHA-256 is stored, so a database
-- leak does not reveal usable session tokens. Logout deletes the row.
create table auth_sessions (
  token_hash text        primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  role       text        not null check (role in ('teacher', 'admin')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index auth_sessions_expires on auth_sessions (expires_at);

-- One row per failed login. client_key is a SHA-256 of the client address
-- (no raw IPs stored). Old rows are pruned by the app.
create table auth_failures (
  id           bigint      generated always as identity primary key,
  client_key   text        not null,
  attempted_at timestamptz not null default now()
);
create index auth_failures_client on auth_failures (client_key, attempted_at);
create index auth_failures_time on auth_failures (attempted_at);
