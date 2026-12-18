-- Derive shared records from the same snapshot as the original purchase.
create function organizer_demo.shared_movements(snapshot jsonb)
returns setof jsonb
language sql immutable set search_path = ''
as $$
  select movement
  from jsonb_array_elements(coalesce((snapshot->>'organizer-demo-gastos-v1')::jsonb, '[]'::jsonb)) as entries(movement)
  union all
  select jsonb_build_object(
    'id', 'card:' || (card->>'id') || ':' || (purchase->>'id'),
    'desc', purchase->>'name',
    'date', purchase->>'date',
    'type', 'expense',
    'category', purchase->'category',
    'categoryId', purchase->'categoryId',
    'sharedWith', purchase->>'sharedWith',
    'sharedTotalCents', gross.cents,
    'cents', (gross.cents + 1) / 2
  )
  from jsonb_array_elements(coalesce((snapshot->>'organizer-demo-gastos-v1-cartoes-v1')::jsonb, '[]'::jsonb)) as cards(card)
  cross join lateral jsonb_array_elements(coalesce(card->'purchases', '[]'::jsonb)) as purchases(purchase)
  cross join lateral (
    select case when purchase->>'cents' ~ '^[0-9]{1,16}$' then (purchase->>'cents')::bigint end as cents
  ) as gross
  where purchase->>'sharedWith' is not null and gross.cents between 2 and 9007199254740991;
$$;
revoke all on function organizer_demo.shared_movements(jsonb) from public, anon, authenticated;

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
  cross join lateral organizer_demo.shared_movements(s.data) as movements(item)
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
  card jsonb;
  cards jsonb;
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
  cards := coalesce((snapshot->>'organizer-demo-gastos-v1-cartoes-v1')::jsonb, '[]'::jsonb);
  for card in select value from jsonb_array_elements(cards) loop
    for item in select value from jsonb_array_elements(coalesce(card->'purchases', '[]'::jsonb)) loop
      if item ? 'sharedWith' then
        if coalesce(card->>'id','') = '' or coalesce(item->>'id','') = ''
           or coalesce(item->>'name','') = '' or item->>'allocation' is distinct from 'shared'
           or coalesce(item->>'date','') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-[0-9]{2}$'
           or coalesce(item->>'cents','') !~ '^[0-9]{1,16}$'
           or not exists (select 1 from organizer_demo.accounts
             where user_id <> owner_id and user_id::text = item->>'sharedWith') then
          raise exception 'Invalid shared card purchase' using errcode = '22023';
        end if;
        if (item->>'cents')::bigint not between 2 and 9007199254740991 then
          raise exception 'Invalid card purchase split' using errcode = '22023';
        end if;
        perform (item->>'date')::date;
      end if;
    end loop;
  end loop;
  return public.organizer_demo_save(account_key, expected_revision, snapshot);
end;
$$;

create or replace function public.organizer_demo_account_settlement(target_month text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  partner uuid;
  own_paid bigint;
  partner_paid bigint;
  expense_balance bigint;
  logged_balance bigint;
  history jsonb;
begin
  if target_month is null or target_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      or not exists (select 1 from organizer_demo.accounts where user_id=viewer) then
    raise exception 'Invalid settlement request' using errcode='42501';
  end if;
  select user_id into strict partner from organizer_demo.accounts where user_id <> viewer;

  select coalesce(sum((e->>'sharedTotalCents')::bigint) filter (where a.user_id=viewer),0),
         coalesce(sum((e->>'sharedTotalCents')::bigint) filter (where a.user_id=partner),0),
         coalesce(sum((case when a.user_id=viewer then 1 else -1 end) *
             ((e->>'sharedTotalCents')::bigint-(e->>'cents')::bigint)),0)
  into own_paid,partner_paid,expense_balance
  from organizer_demo.accounts a
  join organizer_demo.snapshots s on s.key_hash=sha256(convert_to(a.session_key,'UTF8'))
  cross join lateral organizer_demo.shared_movements(s.data) as items(e)
  where s.expires_at > statement_timestamp() and e->>'type'='expense'
    and left(e->>'date',7)=target_month
    and e->>'sharedWith'=(case when a.user_id=viewer then partner else viewer end)::text;

  select coalesce(sum(case when payer=viewer then cents else -cents end),0),
         coalesce(jsonb_agg(jsonb_build_object('cents',cents,'sent',payer=viewer,'date',created_at)
                            order by created_at desc),'[]'::jsonb)
  into logged_balance, history
  from organizer_demo.settlements
  where month=target_month and ((payer=viewer and recipient=partner) or (payer=partner and recipient=viewer));

  return jsonb_build_object('ownPaid',own_paid,'partnerPaid',partner_paid,
    'balance',expense_balance+logged_balance,'history',history,
    'partner',(select coalesce(nullif(raw_user_meta_data->>'display_name',''),email) from auth.users where id=partner));
end;
$$;

