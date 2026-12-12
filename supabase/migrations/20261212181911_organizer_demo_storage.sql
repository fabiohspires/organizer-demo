create schema organizer_demo;
revoke all on schema organizer_demo from public, anon, authenticated;

create table organizer_demo.snapshots (
  key_hash bytea primary key,
  revision integer not null check (revision > 0),
  data jsonb not null,
  expires_at timestamptz not null
);
alter table organizer_demo.snapshots enable row level security;
revoke all on table organizer_demo.snapshots from public, anon, authenticated;
create index organizer_demo_expires_at_idx on organizer_demo.snapshots (expires_at);

create function public.organizer_demo_load(session_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('revision', revision, 'data', data)
  from organizer_demo.snapshots
  where session_key ~ '^[a-f0-9]{64}$'
    and key_hash = sha256(convert_to(session_key, 'UTF8'))
    and expires_at > statement_timestamp();
$$;

create function public.organizer_demo_save(session_key text, expected_revision integer, snapshot jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  digest bytea;
  next_revision integer;
  expiry timestamptz := statement_timestamp() + interval '30 days';
begin
  if session_key is null or session_key !~ '^[a-f0-9]{64}$' or
     expected_revision is null or expected_revision < 0 or
     snapshot is null or jsonb_typeof(snapshot) <> 'object' or
     octet_length(snapshot::text) > 262144 then
    raise exception 'Invalid demo snapshot' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(snapshot) as item(key, value)
    where jsonb_typeof(item.value) <> 'string' or item.key <> all (array[
      'organizer-demo-gastos-v1', 'organizer-demo-gastos-v1-categorias',
      'organizer-demo-gastos-v1-cartoes-v1', 'organizer-demo-gastos-v1-recorrencias-v1',
      'organizer-demo-gastos-v1-limites-v1', 'organizer-demo-gastos-v1-regras-extrato'
    ])
  ) then
    raise exception 'Invalid demo snapshot fields' using errcode = '22023';
  end if;
  digest := sha256(convert_to(session_key, 'UTF8'));
  if expected_revision = 0 then
    perform pg_advisory_xact_lock(489003, 12);
    delete from organizer_demo.snapshots where expires_at <= statement_timestamp();
    if (select count(*) from organizer_demo.snapshots) >= 512 then
      raise exception 'Demo storage is full' using errcode = '54000';
    end if;
    insert into organizer_demo.snapshots (key_hash, revision, data, expires_at)
    values (digest, 1, snapshot, expiry)
    on conflict do nothing
    returning revision into next_revision;
  else
    update organizer_demo.snapshots
    set data = snapshot, revision = revision + 1, expires_at = expiry
    where key_hash = digest and revision = expected_revision and expires_at > statement_timestamp()
    returning revision into next_revision;
  end if;
  return next_revision;
end;
$$;

revoke all on function public.organizer_demo_load(text) from public, anon, authenticated;
revoke all on function public.organizer_demo_save(text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.organizer_demo_load(text) to anon, authenticated;
grant execute on function public.organizer_demo_save(text, integer, jsonb) to anon, authenticated;
