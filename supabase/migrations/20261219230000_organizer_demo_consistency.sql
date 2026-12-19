-- A demo usa somente as funções por conta. As funções internas continuam
-- disponíveis ao proprietário das rotinas SECURITY DEFINER.
revoke execute on function public.organizer_demo_load(text) from public, anon, authenticated;
revoke execute on function public.organizer_demo_save(text, integer, jsonb) from public, anon, authenticated;

-- Ler conta, classificações, partes recebidas e transferências no mesmo snapshot MVCC.
create function public.organizer_demo_account_backup()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'snapshot', public.organizer_demo_account_load(),
    'settlements', public.organizer_demo_account_export_settlements()
  );
$$;
revoke all on function public.organizer_demo_account_backup() from public, anon, authenticated;
grant execute on function public.organizer_demo_account_backup() to authenticated;

-- Preservar transferências como histórico quando expirar a base de cálculo.
-- Uma edição intencional do snapshot ativo continua a recalcular o saldo.
alter table organizer_demo.settlements add column base_expired boolean not null default false;
create index organizer_settlement_month_idx on organizer_demo.settlements (month, payer, recipient);

-- Períodos antigos sem nenhuma despesa compartilhada correspondente não permitem
-- distinguir expiração de uma exclusão. Não inferir uma cobrança nesses casos.
update organizer_demo.settlements t set base_expired = true
where not exists (
  select 1 from organizer_demo.accounts a
  join organizer_demo.snapshots s on s.key_hash = sha256(convert_to(a.session_key, 'UTF8'))
  cross join lateral organizer_demo.shared_movements(s.data) as items(e)
  where a.user_id in (t.payer, t.recipient) and left(e->>'date', 7) = t.month
    and e->>'sharedWith' = (case when a.user_id = t.payer then t.recipient else t.payer end)::text
);

-- organizer_demo_save limpa snapshots expirados ao criar uma nova revisão 1.
-- Registrar a indisponibilidade antes da limpeza, sem copiar dados financeiros.
create function organizer_demo.archive_expired_settlements()
returns trigger language plpgsql set search_path = ''
as $$
declare
  owner_id uuid;
begin
  select user_id into owner_id from organizer_demo.accounts
  where sha256(convert_to(session_key, 'UTF8')) = old.key_hash;
  if owner_id is not null then
    update organizer_demo.settlements t set base_expired = true
    where owner_id in (t.payer, t.recipient) and not t.base_expired
      and exists (
        select 1 from organizer_demo.shared_movements(old.data) as items(e)
        where left(e->>'date', 7) = t.month and e->>'sharedWith' =
          (case when owner_id = t.payer then t.recipient else t.payer end)::text
      );
  end if;
  return old;
end;
$$;
revoke all on function organizer_demo.archive_expired_settlements() from public, anon, authenticated;
create trigger archive_expired_settlements before delete on organizer_demo.snapshots
for each row when (old.expires_at <= statement_timestamp())
execute function organizer_demo.archive_expired_settlements();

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
  expired boolean;
  archived boolean;
begin
  if target_month is null or target_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      or not exists (select 1 from organizer_demo.accounts where user_id=viewer) then
    raise exception 'Invalid settlement request' using errcode='42501';
  end if;
  select user_id into strict partner from organizer_demo.accounts where user_id <> viewer;

  with movements as (
    select a.user_id, e, s.expires_at > statement_timestamp() as active
    from organizer_demo.accounts a
    join organizer_demo.snapshots s on s.key_hash=sha256(convert_to(a.session_key,'UTF8'))
    cross join lateral organizer_demo.shared_movements(s.data) as items(e)
    where a.user_id in (viewer, partner) and e->>'type'='expense'
      and left(e->>'date',7)=target_month
      and e->>'sharedWith'=(case when a.user_id=viewer then partner else viewer end)::text
  )
  select coalesce(sum((e->>'sharedTotalCents')::bigint) filter (where active and a.user_id=viewer),0),
         coalesce(sum((e->>'sharedTotalCents')::bigint) filter (where active and a.user_id=partner),0),
         coalesce(sum((case when a.user_id=viewer then 1 else -1 end) *
             ((e->>'sharedTotalCents')::bigint-(e->>'cents')::bigint)) filter (where active),0),
         coalesce(bool_or(not active), false)
  into own_paid, partner_paid, expense_balance, expired
  from movements a;

  select coalesce(sum(case when payer=viewer then cents else -cents end),0),
         coalesce(jsonb_agg(jsonb_build_object('cents',cents,'sent',payer=viewer,'date',created_at)
                            order by created_at desc, id),'[]'::jsonb), coalesce(bool_or(base_expired), false)
  into logged_balance, history, archived
  from organizer_demo.settlements
  where month=target_month and ((payer=viewer and recipient=partner) or (payer=partner and recipient=viewer));

  if archived or expired then
    return jsonb_build_object('incomplete',true,'history',history,'balance',null,
      'partner',(select email from auth.users where id=partner));
  end if;

  return jsonb_build_object('ownPaid',own_paid,'partnerPaid',partner_paid,
    'balance',expense_balance+logged_balance,'history',history,
    'partner',(select coalesce(nullif(raw_user_meta_data->>'display_name',''),email) from auth.users where id=partner));
end;
$$;

create or replace function public.organizer_demo_account_record_settlement(target_month text, amount bigint, request_id uuid)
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
  if summary->>'balance' is null then
    raise exception 'Incomplete settlement period' using errcode='22023';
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
