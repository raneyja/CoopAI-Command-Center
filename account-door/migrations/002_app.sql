create table if not exists runtime_keys (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);

create table if not exists rate_limit (
  key text primary key,
  count integer not null,
  reset_at timestamptz not null
);

create table if not exists saved_note (
  id integer primary key,
  body text not null,
  saved_at timestamptz not null default now()
);
