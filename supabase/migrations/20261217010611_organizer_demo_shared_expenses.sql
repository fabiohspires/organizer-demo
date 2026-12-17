create or replace function public.organizer_demo_account_load()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  account_key text;
  own_snapshot jsonb;
  incoming jsonb;
begin
  select session_key into account_key from organizer_demo.accounts where user_id = viewer;
  if account_key is null then
    raise exception 'Demo account not provisioned' using errcode = '42501';
  end if;
  own_snapshot := public.organizer_demo_load(account_key);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', 'shared:' || a.user_id || ':' || (item->>'id'),
    'desc', item->>'desc',
    'date', item->>'date',
    'type', 'expense',
    'cents', (item->>'sharedTotalCents')::bigint - (item->>'cents')::bigint,
    'category', item->'category',
    'categoryId', item->'categoryId',
    'sharedReceived', true
  ) order by item->>'date', item->>'id'), '[]'::jsonb)
  into incoming
  from organizer_demo.accounts a
  join organizer_demo.snapshots s on s.key_hash = sha256(convert_to(a.session_key, 'UTF8'))
  cross join lateral jsonb_array_elements(
    case when starts_with(ltrim(s.data->>'organizer-demo-gastos-v1'), '[')
      then (s.data->>'organizer-demo-gastos-v1')::jsonb else '[]'::jsonb end
  ) as movements(item)
  where a.user_id <> viewer and s.expires_at > statement_timestamp()
    and item->>'sharedWith' = viewer::text and item->>'type' = 'expense'
    and item->>'sharedTotalCents' ~ '^[0-9]{1,16}$' and item->>'cents' ~ '^[0-9]{1,16}$';

  if own_snapshot is null and incoming = '[]'::jsonb then return null; end if;
  return coalesce(own_snapshot, '{"revision":0,"data":{}}'::jsonb) || jsonb_build_object('shared', incoming);
end;
$$;

create or replace function public.organizer_demo_account_save(expected_revision integer, snapshot jsonb)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  account_key text;
  movements jsonb;
  item jsonb;
  full_cents bigint;
begin
  select session_key into account_key from organizer_demo.accounts where user_id = owner_id;
  if account_key is null then
    raise exception 'Demo account not provisioned' using errcode = '42501';
  end if;

  movements := coalesce((snapshot->>'organizer-demo-gastos-v1')::jsonb, '[]'::jsonb);
  if jsonb_typeof(movements) <> 'array' then raise exception 'Invalid movements' using errcode = '22023'; end if;
  for item in select value from jsonb_array_elements(movements) loop
    if item ? 'sharedWith' then
      if item->>'type' is distinct from 'expense' or coalesce(item->>'id', '') = ''
         or coalesce(item->>'sharedTotalCents', '') !~ '^[0-9]{1,16}$'
         or not exists (select 1 from organizer_demo.accounts
           where user_id <> owner_id and user_id::text = item->>'sharedWith') then
        raise exception 'Invalid shared expense' using errcode = '22023';
      end if;
      full_cents := (item->>'sharedTotalCents')::bigint;
      if full_cents not between 2 and 9007199254740991 or
         item->>'cents' is distinct from ((full_cents + 1) / 2)::text then
        raise exception 'Invalid expense split' using errcode = '22023';
      end if;
    end if;
  end loop;
  return public.organizer_demo_save(account_key, expected_revision, snapshot);
end;
$$;

create function public.organizer_demo_account_recipients()
returns table (id uuid, email text)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.email::text
  from organizer_demo.accounts a join auth.users u on u.id = a.user_id
  where a.user_id <> (select auth.uid())
    and exists (select 1 from organizer_demo.accounts me where me.user_id = (select auth.uid()))
  order by u.email;
$$;
revoke all on function public.organizer_demo_account_recipients() from public, anon, authenticated;
grant execute on function public.organizer_demo_account_recipients() to authenticated;
