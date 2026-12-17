create function public.organizer_demo_account_export_settlements()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'month', month, 'cents', cents, 'sent', payer = (select auth.uid()), 'date', created_at
  ) order by created_at, id), '[]'::jsonb)
  from organizer_demo.settlements
  where (select auth.uid()) in (payer, recipient)
    and exists (select 1 from organizer_demo.accounts where user_id = (select auth.uid()));
$$;
revoke all on function public.organizer_demo_account_export_settlements() from public, anon, authenticated;
grant execute on function public.organizer_demo_account_export_settlements() to authenticated;
