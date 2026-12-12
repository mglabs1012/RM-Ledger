-- Fee receipt, trash for deed files, employees can add banks/branches, your lenders instead of the samples.

-- 1. Government fee receipt read from the registered deed (stamp duty, surcharge, registration fee, ...).
--    Lives on the record so employees who upload the deed can fill it; billing (admin) reads from it.
alter table public.executions add column if not exists fees jsonb not null default '{}'::jsonb;

-- 2. Trash for final-deed versions: deleting moves a version to the trash; only an admin empties it.
alter table public.deed_versions add column if not exists deleted_at timestamptz;
drop policy if exists deeds_update_admin on public.deed_versions;
create policy deeds_update_admin on public.deed_versions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 3. Any active user may ADD a bank or branch (editing and removing stays admin-only).
drop policy if exists banks_insert_staff on public.banks;
create policy banks_insert_staff on public.banks for insert to authenticated with check (public.is_active_user());
drop policy if exists branches_insert_staff on public.bank_branches;
create policy branches_insert_staff on public.bank_branches for insert to authenticated with check (public.is_active_user());

-- 4. Remove the sample banks that no record uses (and that you don't work with).
delete from public.bank_branches br
 using public.banks b
 where br.bank_id = b.id
   and b.short_code in ('ICICI','BOB','PNB','BAJAJ','LICHF','AAVAS')
   and not exists (select 1 from public.executions e where e.bank_id = b.id or e.branch_id = br.id);
delete from public.banks b
 where b.short_code in ('ICICI','BOB','PNB','BAJAJ','LICHF','AAVAS')
   and not exists (select 1 from public.executions e where e.bank_id = b.id);

-- 5. Your lenders (from the 2026 legal detail sheet). Existing ones are kept as they are.
insert into public.banks (name, short_code, type, default_fee, checklist, mis_columns, active, sort)
select v.name, v.code, v.type, 0, '[]'::jsonb, '[]'::jsonb, true, 0
from (values
  ('Tyger Capital',                        'TYGER',   'NBFC'),
  ('Tyger Home Finance',                   'TYGERHF', 'HFC'),
  ('Piramal Finance',                      'PIRAMAL', 'NBFC'),
  ('Axis Bank',                            'AXIS',    'Bank'),
  ('AU Small Finance Bank',                'AU',      'SFB'),
  ('State Bank of India',                  'SBI',     'Bank'),
  ('Cholamandalam Investment and Finance', 'CHOLA',   'NBFC'),
  ('ESAF Small Finance Bank',              'ESAF',    'SFB'),
  ('Easy Home Finance',                    'EASY',    'HFC'),
  ('Fedbank Financial Services',           'FEDBANK', 'NBFC'),
  ('Motilal Oswal Home Finance',           'MOTILAL', 'HFC'),
  ('HDFC Bank',                            'HDFC',    'Bank'),
  ('Equitas Small Finance Bank',           'EQUITAS', 'SFB'),
  ('Bandhan Bank',                         'BANDHAN', 'Bank'),
  ('Fusion Finance',                       'FUSION',  'NBFC'),
  ('Poonawalla Fincorp',                   'POONA',   'NBFC'),
  ('SMFG India Credit (Fullerton)',        'SMFG',    'NBFC'),
  ('Aditya Birla Housing Finance',         'ABHFL',   'HFC'),
  ('SMPL Finance',                         'SMPL',    'NBFC'),
  ('Shriram Finance',                      'SHRIRAM', 'NBFC'),
  ('Ummeed Housing Finance',               'UMMEED',  'HFC'),
  ('Arka Fincap',                          'ARKA',    'NBFC'),
  ('Bank of India',                        'BOI',     'Bank'),
  ('Kotak Mahindra Bank',                  'KOTAK',   'Bank'),
  ('Jana Small Finance Bank',              'JANA',    'SFB'),
  ('Godrej Housing Finance',               'GODREJ',  'HFC'),
  ('Religare Finvest',                     'RELIGARE','NBFC')
) as v(name, code, type)
where not exists (select 1 from public.banks b where lower(b.name) = lower(v.name) or upper(b.short_code) = v.code);

-- Branches seen in the sheet
insert into public.bank_branches (bank_id, name, city, active)
select b.id, v.branch, v.city, true
from (values ('BANDHAN','Ajmer','Ajmer'), ('BANDHAN','Kishangarh','Kishangarh'),
             ('SBI','Makhupura','Ajmer'), ('SBI','RASMECC Ajmer','Ajmer')) as v(code, branch, city)
join public.banks b on upper(b.short_code) = v.code
where not exists (select 1 from public.bank_branches x where x.bank_id = b.id and lower(x.name) = lower(v.branch));
