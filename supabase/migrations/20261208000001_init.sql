-- =====================================================================
-- RM Ledger â€” initial schema
-- Tables, enums, ref numbers, row-level security, audit trigger, storage
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Enums ----------
create type public.user_role   as enum ('admin', 'rm');
create type public.exec_status as enum ('scheduled','in_progress','executed','on_hold','completed','delivered','cancelled');
create type public.master_kind as enum ('sro','deed_type','issue','remark','property_type','area_unit','version_reason');

-- ---------- Profiles (one per login) ----------
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text not null,
  username   text not null unique,
  phone      text,
  role       public.user_role not null default 'rm',
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Create a profile automatically whenever a login is created (admin-users function / dashboard)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, username, phone, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'username',  split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'phone',
    coalesce((new.raw_user_meta_data->>'role')::public.user_role, 'rm')
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and active);
$$;

create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active);
$$;

-- ---------- Settings (single row) ----------
create table public.settings (
  id               int primary key default 1 check (id = 1),
  firm_name        text not null default 'Your Firm Name',
  firm_address     text default '',
  firm_phone       text default '',
  firm_email       text default '',
  overdue_days     int  not null default 3,
  autofill_enabled boolean not null default false,
  updated_at       timestamptz not null default now()
);
insert into public.settings (id) values (1);

-- ---------- Banks & branches ----------
create table public.banks (
  id             uuid primary key default gen_random_uuid(),
  name           text not null unique,
  short_code     text not null unique,
  type           text not null default 'Bank' check (type in ('Bank','NBFC','HFC','SFB','Other')),
  default_fee    numeric(12,2) default 0,
  checklist      jsonb not null default '[]'::jsonb,   -- ["Original title deed", ...]
  mis_columns    jsonb not null default '[]'::jsonb,   -- [{"key":"ref_no","label":"Our Ref"}, ...]
  import_mapping jsonb not null default '{}'::jsonb,   -- {"Excel header": "field_key"}
  active         boolean not null default true,
  sort           int not null default 0,
  created_at     timestamptz not null default now()
);

create table public.bank_branches (
  id            uuid primary key default gen_random_uuid(),
  bank_id       uuid not null references public.banks(id) on delete cascade,
  name          text not null,
  city          text,
  ifsc          text,
  officer_name  text,
  officer_phone text,
  officer_email text,
  address       text,
  active        boolean not null default true,
  unique (bank_id, name)
);

-- ---------- Dropdown masters ----------
create table public.masters (
  id      uuid primary key default gen_random_uuid(),
  kind    public.master_kind not null,
  "group" text,
  label   text not null,
  active  boolean not null default true,
  sort    int not null default 0,
  unique (kind, label)
);

-- ---------- Import history ----------
create table public.imports (
  id           uuid primary key default gen_random_uuid(),
  file_name    text not null,
  bank_id      uuid references public.banks(id),
  rows_total   int not null default 0,
  rows_created int not null default 0,
  rows_skipped int not null default 0,
  errors       jsonb not null default '[]'::jsonb,
  created_by   uuid references public.profiles(id) default auth.uid(),
  created_at   timestamptz not null default now()
);

-- ---------- Executions (the ledger) ----------
create table public.ref_counters (year int primary key, last int not null default 0);

create table public.executions (
  id                uuid primary key default gen_random_uuid(),
  ref_no            text unique,
  -- case
  bank_id           uuid references public.banks(id),
  branch_id         uuid references public.bank_branches(id),
  bank_case_no      text,
  loan_account_no   text,
  application_no    text,
  bank_officer      text,
  assigned_date     date default current_date,
  -- work
  status            public.exec_status not null default 'scheduled',
  assigned_to       uuid references public.profiles(id),
  created_by        uuid references public.profiles(id) default auth.uid(),
  deed_type_id      uuid references public.masters(id),
  priority          text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  -- parties
  borrower_name     text,
  owners            jsonb not null default '[]'::jsonb,  -- [{name,father_or_husband,address,mobile,aadhaar_last4}]
  loan_amount       numeric(14,2),
  -- property
  property_type_id  uuid references public.masters(id),
  property_address  text,
  plot_khasra_no    text,
  area              numeric(14,3),
  area_unit         text,
  village_ward      text,
  tehsil            text,
  district          text,
  -- execution
  sro_id            uuid references public.masters(id),
  execution_date    date,
  appointment_time  text,
  token_no          text,
  -- registration
  document_no       text,
  book_no           text,
  volume_no         text,
  page_from         text,
  page_to           text,
  registration_date date,
  stamp_duty        numeric(12,2),
  registration_fee  numeric(12,2),
  -- witnesses
  witness_1         jsonb not null default '{}'::jsonb,  -- {name,father_name,address,mobile}
  witness_2         jsonb not null default '{}'::jsonb,
  -- checklist
  checklist         jsonb not null default '[]'::jsonb,  -- [{item,done,by,at}]
  -- issue
  issue_ids         uuid[] not null default '{}',
  issue_note        text,
  issue_open        boolean not null default false,
  -- delivery
  certified_copy_status text not null default 'not_applied' check (certified_copy_status in ('not_applied','applied','received')),
  delivered_to_bank_date date,
  delivery_mode     text check (delivery_mode in ('hand','courier','email')),
  courier_ref       text,
  bank_ack_received boolean not null default false,
  -- misc
  remarks           text,
  custom            jsonb not null default '{}'::jsonb,
  import_id         uuid references public.imports(id),
  acting_as         uuid references public.profiles(id),   -- set by admin in "view as" mode
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  updated_by        uuid references public.profiles(id) default auth.uid(),
  deleted_at        timestamptz
);

create index on public.executions (bank_id);
create index on public.executions (assigned_to);
create index on public.executions (status);
create index on public.executions (execution_date);
create index on public.executions (loan_account_no);
create index on public.executions (document_no);

create or replace function public.can_access_execution(eid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.executions e
    where e.id = eid and e.deleted_at is null
      and (e.assigned_to = auth.uid() or e.created_by = auth.uid())
  );
$$;

-- Before insert: ref no, defaults, guard rails
create or replace function public.executions_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare y int := extract(year from now())::int; n int;
begin
  if current_setting('app.restoring', true) = 'on' then return new; end if;
  insert into public.ref_counters(year, last) values (y, 1)
    on conflict (year) do update set last = public.ref_counters.last + 1
    returning last into n;
  new.ref_no     := 'RM-' || y || '-' || lpad(n::text, 4, '0');
  new.created_by := coalesce(auth.uid(), new.created_by);
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  if new.assigned_to is null then new.assigned_to := new.created_by; end if;
  if not public.is_admin() then
    new.assigned_to := auth.uid();   -- employees can only create their own work
    new.acting_as   := null;
    new.deleted_at  := null;
  end if;
  if array_length(new.issue_ids, 1) > 0 then new.issue_open := true; end if;
  if new.issue_open and new.status not in ('cancelled') then new.status := 'on_hold'; end if;
  return new;
end $$;

-- Before update: stamp, guard rails, status rules
create or replace function public.executions_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('app.restoring', true) = 'on' then return new; end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.ref_no     := old.ref_no;
  new.created_by := old.created_by;
  if not public.is_admin() then
    if new.assigned_to is distinct from old.assigned_to then raise exception 'Only admin can reassign records'; end if;
    if new.deleted_at  is distinct from old.deleted_at  then raise exception 'Only admin can delete records'; end if;
    if new.status = 'cancelled' and old.status <> 'cancelled' then raise exception 'Only admin can cancel records'; end if;
    new.acting_as := null;
  end if;
  -- raising / resolving issues
  if coalesce(array_length(new.issue_ids, 1), 0) > 0 and not old.issue_open and new.issue_ids is distinct from old.issue_ids then
    new.issue_open := true;
  end if;
  if new.issue_open and not old.issue_open and new.status not in ('cancelled') then new.status := 'on_hold'; end if;
  if not new.issue_open and old.issue_open then
    new.issue_ids := '{}';
    if new.status = 'on_hold' then new.status := 'in_progress'; end if;
  end if;
  -- completed / delivered need a final deed
  if new.status in ('completed','delivered') and old.status not in ('completed','delivered')
     and not exists (select 1 from public.deed_versions d where d.execution_id = new.id) then
    raise exception 'Upload the final deed PDF before marking as %', new.status;
  end if;
  return new;
end $$;

create trigger executions_bi before insert on public.executions for each row execute function public.executions_before_insert();
create trigger executions_bu before update on public.executions for each row execute function public.executions_before_update();

-- ---------- Timeline / audit ----------
create table public.execution_events (
  id           bigint generated always as identity primary key,
  execution_id uuid not null references public.executions(id) on delete cascade,
  actor        uuid references public.profiles(id) default auth.uid(),
  acting_as    uuid references public.profiles(id),
  type         text not null check (type in ('created','imported','updated','status_changed','assigned','remark',
                 'deed_uploaded','deed_deleted','issue_raised','issue_resolved','autofill_used','delivered','billed','paid','deleted','restored')),
  message      text,
  diff         jsonb,
  admin_only   boolean not null default false,
  created_at   timestamptz not null default now()
);
create index on public.execution_events (execution_id, created_at desc);
create index on public.execution_events (created_at desc);

-- Audit trigger â€” writes the timeline; cannot be bypassed by the app
create or replace function public.executions_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  d jsonb := '{}'::jsonb; k text; o jsonb; n jsonb;
  -- 'remarks' mirrors the latest timeline remark, so it is not audited twice
  skip text[] := array['updated_at','updated_by','acting_as','created_at','ref_no','created_by','remarks'];
  who uuid := coalesce(auth.uid(), new.updated_by);
begin
  if current_setting('app.restoring', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    insert into public.execution_events(execution_id, actor, acting_as, type, message)
    values (new.id, who, new.acting_as,
            case when new.import_id is not null then 'imported' else 'created' end,
            case when new.import_id is not null
                 then 'Imported from ' || coalesce((select file_name from public.imports where id = new.import_id), 'file')
                 else 'Record created' end);
    return new;
  end if;

  for k, n in select * from jsonb_each(to_jsonb(new)) loop
    if k = any(skip) then continue; end if;
    o := to_jsonb(old) -> k;
    if o is distinct from n then d := d || jsonb_build_object(k, jsonb_build_array(o, n)); end if;
  end loop;
  if d = '{}'::jsonb then return new; end if;

  if d ? 'status' then
    insert into public.execution_events(execution_id, actor, acting_as, type, message, diff)
    values (new.id, who, new.acting_as,
            case when new.status = 'delivered' then 'delivered' else 'status_changed' end,
            'Status: ' || old.status || ' â†’ ' || new.status, jsonb_build_object('status', d->'status'));
    d := d - 'status';
  end if;
  if d ? 'assigned_to' then
    insert into public.execution_events(execution_id, actor, acting_as, type, message, diff)
    values (new.id, who, new.acting_as, 'assigned',
            'Assigned to ' || coalesce((select full_name from public.profiles where id = new.assigned_to), 'â€”'),
            jsonb_build_object('assigned_to', d->'assigned_to'));
    d := d - 'assigned_to';
  end if;
  if d ? 'issue_open' then
    insert into public.execution_events(execution_id, actor, acting_as, type, message, diff)
    values (new.id, who, new.acting_as,
            case when new.issue_open then 'issue_raised' else 'issue_resolved' end,
            case when new.issue_open
                 then 'Issue: ' || coalesce((select string_agg(label, ', ') from public.masters where id = any(new.issue_ids)), '') ||
                      coalesce(' â€” ' || new.issue_note, '')
                 else 'Issue resolved' end,
            null);
    d := d - 'issue_open' - 'issue_ids' - 'issue_note';
  end if;
  if d ? 'deleted_at' then
    insert into public.execution_events(execution_id, actor, acting_as, type, message)
    values (new.id, who, new.acting_as, case when new.deleted_at is null then 'restored' else 'deleted' end,
            case when new.deleted_at is null then 'Record restored' else 'Record deleted' end);
    d := d - 'deleted_at';
  end if;
  if d <> '{}'::jsonb then
    insert into public.execution_events(execution_id, actor, acting_as, type, message, diff)
    values (new.id, who, new.acting_as, 'updated',
            'Updated ' || (select string_agg(x, ', ') from jsonb_object_keys(d) x), d);
  end if;
  return new;
end $$;

create trigger executions_audit_ai after insert on public.executions for each row execute function public.executions_audit();
create trigger executions_audit_au after update on public.executions for each row execute function public.executions_audit();

-- ---------- Final deed versions ----------
create table public.deed_versions (
  id           uuid primary key default gen_random_uuid(),
  execution_id uuid not null references public.executions(id) on delete cascade,
  version      int not null,
  path         text not null unique,
  file_name    text not null,
  size         bigint,
  reason       text,
  uploaded_by  uuid references public.profiles(id) default auth.uid(),
  acting_as    uuid references public.profiles(id),
  uploaded_at  timestamptz not null default now(),
  is_current   boolean not null default true,
  unique (execution_id, version)
);

create or replace function public.deed_versions_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('app.restoring', true) = 'on' then return new; end if;
  perform 1 from public.executions where id = new.execution_id for update;  -- serialise version numbers
  select coalesce(max(version), 0) + 1 into new.version from public.deed_versions where execution_id = new.execution_id;
  new.uploaded_by := coalesce(auth.uid(), new.uploaded_by);
  new.is_current  := true;
  if not public.is_admin() then new.acting_as := null; end if;
  update public.deed_versions set is_current = false where execution_id = new.execution_id and is_current;
  return new;
end $$;

create or replace function public.deed_versions_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('app.restoring', true) = 'on' then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then
    insert into public.execution_events(execution_id, actor, acting_as, type, message)
    values (new.execution_id, new.uploaded_by, new.acting_as, 'deed_uploaded',
            'Final deed v' || new.version || ' uploaded (' || new.file_name || ')' || coalesce(' â€” ' || new.reason, ''));
    return new;
  else
    insert into public.execution_events(execution_id, actor, type, message)
    values (old.execution_id, auth.uid(), 'deed_deleted', 'Final deed v' || old.version || ' deleted (' || old.file_name || ')');
    if old.is_current then
      update public.deed_versions set is_current = true
      where id = (select id from public.deed_versions where execution_id = old.execution_id order by version desc limit 1);
    end if;
    return old;
  end if;
end $$;

create trigger deed_versions_bi before insert on public.deed_versions for each row execute function public.deed_versions_before_insert();
create trigger deed_versions_ai after insert on public.deed_versions for each row execute function public.deed_versions_after();
create trigger deed_versions_ad after delete on public.deed_versions for each row execute function public.deed_versions_after();

-- ---------- Billing (admin only) ----------
create table public.execution_billing (
  execution_id     uuid primary key references public.executions(id) on delete cascade,
  professional_fee numeric(12,2) not null default 0,
  expenses         jsonb not null default '{}'::jsonb,  -- {"conveyance":0,"certified_copy":0,"misc":0}
  invoice_no       text,
  invoice_date     date,
  billed           boolean not null default false,
  payment_received boolean not null default false,
  amount_received  numeric(12,2),
  payment_date     date,
  payment_ref      text,
  updated_at       timestamptz not null default now()
);

create or replace function public.billing_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('app.restoring', true) = 'on' then return new; end if;
  new.updated_at := now();
  if new.billed and (tg_op = 'INSERT' or not old.billed) then
    insert into public.execution_events(execution_id, type, message, admin_only)
    values (new.execution_id, 'billed', 'Billed' || coalesce(' â€” invoice ' || new.invoice_no, ''), true);
  end if;
  if new.payment_received and (tg_op = 'INSERT' or not old.payment_received) then
    insert into public.execution_events(execution_id, type, message, admin_only)
    values (new.execution_id, 'paid', 'Payment received' || coalesce(' â€” ' || new.payment_ref, ''), true);
  end if;
  return new;
end $$;
create trigger billing_audit before insert or update on public.execution_billing for each row execute function public.billing_audit();

-- ---------- Backups history ----------
create table public.backups (
  id         uuid primary key default gen_random_uuid(),
  type       text not null check (type in ('manual','nightly','restore')),
  size       bigint,
  note       text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- =====================================================================
-- Row-level security
-- =====================================================================
alter table public.profiles          enable row level security;
alter table public.settings          enable row level security;
alter table public.banks             enable row level security;
alter table public.bank_branches     enable row level security;
alter table public.masters           enable row level security;
alter table public.imports           enable row level security;
alter table public.ref_counters      enable row level security;
alter table public.executions        enable row level security;
alter table public.execution_events  enable row level security;
alter table public.deed_versions     enable row level security;
alter table public.execution_billing enable row level security;
alter table public.backups           enable row level security;

-- profiles: everyone signed in can read names; only admin edits
create policy profiles_read  on public.profiles for select to authenticated using (true);
create policy profiles_admin on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- reference data: read for active users, write for admin
create policy settings_read  on public.settings for select to authenticated using (public.is_active_user());
create policy settings_admin on public.settings for update to authenticated using (public.is_admin());

create policy banks_read  on public.banks for select to authenticated using (public.is_active_user());
create policy banks_admin on public.banks for all    to authenticated using (public.is_admin()) with check (public.is_admin());

create policy branches_read  on public.bank_branches for select to authenticated using (public.is_active_user());
create policy branches_admin on public.bank_branches for all    to authenticated using (public.is_admin()) with check (public.is_admin());

create policy masters_read  on public.masters for select to authenticated using (public.is_active_user());
create policy masters_admin on public.masters for all    to authenticated using (public.is_admin()) with check (public.is_admin());

create policy imports_admin on public.imports for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy backups_admin on public.backups for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- ref_counters: no policies â†’ only reachable through the security-definer trigger

-- executions
create policy exec_read on public.executions for select to authenticated
  using (public.is_admin() or (public.is_active_user() and deleted_at is null and (assigned_to = auth.uid() or created_by = auth.uid())));
create policy exec_insert on public.executions for insert to authenticated
  with check (public.is_active_user());
create policy exec_update on public.executions for update to authenticated
  using (public.is_admin() or (public.is_active_user() and deleted_at is null and (assigned_to = auth.uid() or created_by = auth.uid())))
  with check (public.is_admin() or assigned_to = auth.uid() or created_by = auth.uid());
create policy exec_delete on public.executions for delete to authenticated using (public.is_admin());

-- events: read if you can see the record (billing events admin-only); users may only add remarks / autofill notes
create policy events_read on public.execution_events for select to authenticated
  using (public.is_admin() or (not admin_only and public.can_access_execution(execution_id)));
create policy events_insert on public.execution_events for insert to authenticated
  with check (type in ('remark','autofill_used') and actor = auth.uid() and not admin_only
              and public.can_access_execution(execution_id)
              and (acting_as is null or public.is_admin()));
-- no update / delete policies â†’ the timeline is permanent

-- deed versions
create policy deeds_read   on public.deed_versions for select to authenticated using (public.can_access_execution(execution_id));
create policy deeds_insert on public.deed_versions for insert to authenticated with check (public.can_access_execution(execution_id));
create policy deeds_delete on public.deed_versions for delete to authenticated using (public.is_admin());

-- billing
create policy billing_admin on public.execution_billing for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- =====================================================================
-- Storage: private bucket for final deeds  (path: <execution_id>/v<n>-<timestamp>.pdf)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('final-deeds', 'final-deeds', false, 15728640, array['application/pdf'])
on conflict (id) do nothing;

create policy deeds_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'final-deeds' and public.can_access_execution(((storage.foldername(name))[1])::uuid));
create policy deeds_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'final-deeds' and public.can_access_execution(((storage.foldername(name))[1])::uuid));
create policy deeds_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'final-deeds' and public.is_admin());

-- =====================================================================
-- Realtime (respects RLS)
-- =====================================================================
alter publication supabase_realtime add table public.executions, public.execution_events, public.deed_versions;
