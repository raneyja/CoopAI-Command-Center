create table if not exists staff_links (
  hash text primary key,
  email text not null,
  expires_at timestamptz not null
);

create table if not exists staff_sessions (
  hash text primary key,
  email text not null,
  expires_at timestamptz not null
);

create index if not exists staff_links_email_idx on staff_links (email);
create index if not exists staff_sessions_email_idx on staff_sessions (email);
