-- =====================================================================
-- One-file backup restore (admin only).
-- The app sends table rows in chunks; triggers stand aside while app.restoring = on,
-- so ref numbers, timestamps and history are restored exactly as they were.
-- =====================================================================

create or replace function public.admin_restore_wipe() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  perform set_config('app.restoring', 'on', true);
  delete from public.executions;        -- cascades to events, deed_versions, billing
  delete from public.imports;
  delete from public.bank_branches;
  delete from public.banks;
  delete from public.masters;
end $$;

create or replace function public.admin_restore_rows(tbl text, rows jsonb, merge boolean default true) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0;
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  perform set_config('app.restoring', 'on', true);
  case tbl
    when 'settings' then
      update public.settings s set firm_name = r.firm_name, firm_address = r.firm_address, firm_phone = r.firm_phone,
        firm_email = r.firm_email, overdue_days = r.overdue_days, autofill_enabled = r.autofill_enabled
      from jsonb_populate_recordset(null::public.settings, rows) r where s.id = 1;
    when 'banks' then
      insert into public.banks select * from jsonb_populate_recordset(null::public.banks, rows) on conflict do nothing;
    when 'bank_branches' then
      insert into public.bank_branches select * from jsonb_populate_recordset(null::public.bank_branches, rows) on conflict do nothing;
    when 'masters' then
      insert into public.masters select * from jsonb_populate_recordset(null::public.masters, rows) on conflict do nothing;
    when 'imports' then
      insert into public.imports select * from jsonb_populate_recordset(null::public.imports, rows) on conflict do nothing;
    when 'executions' then
      insert into public.executions select * from jsonb_populate_recordset(null::public.executions, rows) on conflict do nothing;
    when 'execution_events' then
      if merge then
        insert into public.execution_events (execution_id, actor, acting_as, type, message, diff, admin_only, created_at)
        select r.execution_id, r.actor, r.acting_as, r.type, r.message, r.diff, r.admin_only, r.created_at
        from jsonb_populate_recordset(null::public.execution_events, rows) r
        where exists (select 1 from public.executions e where e.id = r.execution_id)
          and not exists (select 1 from public.execution_events x
                          where x.execution_id = r.execution_id and x.created_at = r.created_at and x.type = r.type);
      else
        insert into public.execution_events overriding system value
        select * from jsonb_populate_recordset(null::public.execution_events, rows) on conflict do nothing;
      end if;
    when 'deed_versions' then
      insert into public.deed_versions select * from jsonb_populate_recordset(null::public.deed_versions, rows) on conflict do nothing;
    when 'execution_billing' then
      insert into public.execution_billing select * from jsonb_populate_recordset(null::public.execution_billing, rows) on conflict do nothing;
    else
      raise exception 'Unknown table %', tbl;
  end case;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.admin_restore_finish() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  -- keep ref numbers counting up from the highest restored one
  insert into public.ref_counters(year, last)
  select split_part(ref_no, '-', 2)::int, max(split_part(ref_no, '-', 3)::int)
  from public.executions where ref_no ~ '^RM-\d{4}-\d+$'
  group by 1
  on conflict (year) do update set last = greatest(public.ref_counters.last, excluded.last);
  perform setval(pg_get_serial_sequence('public.execution_events', 'id'),
                 greatest(coalesce((select max(id) from public.execution_events), 0), 1));
end $$;

revoke all on function public.admin_restore_wipe() from public, anon;
revoke all on function public.admin_restore_rows(text, jsonb, boolean) from public, anon;
revoke all on function public.admin_restore_finish() from public, anon;
grant execute on function public.admin_restore_wipe() to authenticated;
grant execute on function public.admin_restore_rows(text, jsonb, boolean) to authenticated;
grant execute on function public.admin_restore_finish() to authenticated;
