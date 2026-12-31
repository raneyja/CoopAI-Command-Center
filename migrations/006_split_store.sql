create sequence if not exists app_chats_order;

create table if not exists app_chats (
  stage text not null,
  owner text not null,
  project_id text not null,
  id text not null,
  customer_id text not null default '',
  title text not null default '',
  turns jsonb not null default '[]'::jsonb,
  touched bigint not null default nextval('app_chats_order'),
  primary key (stage, owner, project_id, id)
);
create index if not exists app_chats_recent_idx on app_chats (stage, owner, project_id, touched desc);
create index if not exists app_chats_id_idx on app_chats (stage, owner, id);

create table if not exists app_audit (
  seq bigint generated always as identity primary key,
  stage text not null,
  customer_id text not null,
  at text not null,
  line jsonb not null
);
create index if not exists app_audit_customer_idx on app_audit (stage, customer_id, at);
create index if not exists app_audit_at_idx on app_audit (stage, at);

-- Moves chats and audit lines still held inside the shared document. The caller holds the row lock.
create or replace function app_store_split(target text) returns void language plpgsql as $$
declare
  doc jsonb;
begin
  select document into doc from app_store where stage = target for update;
  if doc is null then return; end if;

  if jsonb_typeof(doc->'chats') = 'array' then
    -- The document lists the newest chat first.
    insert into app_chats (stage, owner, project_id, id, customer_id, title, turns)
    select target,
      coalesce(c->>'owner', ''),
      coalesce(c->>'projectId', ''),
      coalesce(c->>'id', gen_random_uuid()::text),
      -- Chats saved before customers existed belong to their project's customer or the test customer.
      coalesce(nullif(c->>'customerId', ''), (
        select nullif(p->>'customerId', '')
        from jsonb_array_elements(case when jsonb_typeof(doc->'projects') = 'array' then doc->'projects' else '[]'::jsonb end) p
        where coalesce(c->>'projectId', '') <> '' and p->>'id' = c->>'projectId'
        limit 1
      ), 'coopai-test'),
      coalesce((
        select btrim(regexp_replace(t->>'question', '\s+', ' ', 'g'))
        from jsonb_array_elements(case when jsonb_typeof(c->'turns') = 'array' then c->'turns' else '[]'::jsonb end) with ordinality as x(t, n)
        where btrim(coalesce(regexp_replace(t->>'question', '\s+', ' ', 'g'), '')) <> ''
        order by n limit 1
      ), ''),
      case when jsonb_typeof(c->'turns') = 'array' then c->'turns' else '[]'::jsonb end
    from jsonb_array_elements(doc->'chats') with ordinality as y(c, n)
    where jsonb_typeof(c) = 'object'
    order by n desc
    on conflict (stage, owner, project_id, id) do update
      set turns = excluded.turns, title = excluded.title, customer_id = excluded.customer_id, touched = excluded.touched;
  end if;

  if jsonb_typeof(doc->'audit') = 'array' then
    insert into app_audit (stage, customer_id, at, line)
    select target, coalesce(l->>'customerId', ''), coalesce(l->>'at', ''), l
    from jsonb_array_elements(doc->'audit') with ordinality as z(l, n)
    where jsonb_typeof(l) = 'object'
    order by n;
  end if;

  update app_store set document = doc - 'chats' - 'audit' where stage = target;
end
$$;

select app_store_split(stage) from app_store;

-- Accounts are no longer rewritten on reads, so fill in any that are missing.
insert into coopai_accounts (id, email, name)
select a->>'id', a->>'email', coalesce(a->>'name', '')
from app_store, jsonb_array_elements(case when jsonb_typeof(document->'accounts') = 'array' then document->'accounts' else '[]'::jsonb end) a
where coalesce(a->>'id', '') <> '' and coalesce(a->>'email', '') <> ''
on conflict do nothing;
