create table if not exists app_store (
  stage text primary key,
  document jsonb not null
);
