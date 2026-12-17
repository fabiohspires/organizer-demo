create table organizer_demo.settlements (
  id uuid primary key,
  payer uuid not null references organizer_demo.accounts(user_id),
  recipient uuid not null references organizer_demo.accounts(user_id),
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  cents bigint not null check (cents between 1 and 9007199254740991),
  created_at timestamptz not null default now(),
  check (payer <> recipient)
);
alter table organizer_demo.settlements enable row level security;
revoke all on organizer_demo.settlements from public, anon, authenticated;

create function public.organizer_demo_account_settlement(target_month text)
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
  cross join lateral jsonb_array_elements(coalesce((s.data->>'organizer-demo-gastos-v1')::jsonb,'[]'::jsonb)) as items(e)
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

create function public.organizer_demo_account_record_settlement(target_month text, amount bigint, request_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  partner uuid;
  summary jsonb;
begin
  perform pg_advisory_xact_lock(723014, 1);
  summary := public.organizer_demo_account_settlement(target_month);
  if exists (select 1 from organizer_demo.settlements where id=request_id and payer=viewer and month=target_month and cents=amount) then
    return summary;
  end if;
  if amount is null or amount < 1 or amount > -(summary->>'balance')::bigint then
    raise exception 'Amount exceeds pending settlement' using errcode='22023';
  end if;
  select user_id into strict partner from organizer_demo.accounts where user_id <> viewer;
  insert into organizer_demo.settlements(id,payer,recipient,month,cents)
  values (request_id,viewer,partner,target_month,amount);
  return public.organizer_demo_account_settlement(target_month);
end;
$$;

revoke all on function public.organizer_demo_account_settlement(text) from public, anon, authenticated;
revoke all on function public.organizer_demo_account_record_settlement(text,bigint,uuid) from public, anon, authenticated;
grant execute on function public.organizer_demo_account_settlement(text) to authenticated;
grant execute on function public.organizer_demo_account_record_settlement(text,bigint,uuid) to authenticated;
