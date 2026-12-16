create table organizer_demo.accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_key text not null unique default encode(extensions.gen_random_bytes(32), 'hex')
);
alter table organizer_demo.accounts enable row level security;
revoke all on organizer_demo.accounts from public, anon, authenticated;

create function public.organizer_demo_account_load()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select public.organizer_demo_load(session_key)
  from organizer_demo.accounts where user_id = (select auth.uid());
$$;

create function public.organizer_demo_account_save(expected_revision integer, snapshot jsonb)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  account_key text;
begin
  select session_key into account_key
  from organizer_demo.accounts where user_id = (select auth.uid());
  if account_key is null then
    raise exception 'Demo account not provisioned' using errcode = '42501';
  end if;
  return public.organizer_demo_save(account_key, expected_revision, snapshot);
end;
$$;

revoke all on function public.organizer_demo_account_load() from public, anon, authenticated;
revoke all on function public.organizer_demo_account_save(integer, jsonb) from public, anon, authenticated;
grant execute on function public.organizer_demo_account_load() to authenticated;
grant execute on function public.organizer_demo_account_save(integer, jsonb) to authenticated;
