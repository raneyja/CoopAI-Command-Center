create table if not exists app_records (
  stage text not null,
  version_id text not null,
  records jsonb not null,
  primary key (stage, version_id)
);
