-- New Supabase projects no longer expose public tables to API roles automatically.
-- Signed-in users ("authenticated") and server functions ("service_role") get table access here;
-- row-level security policies still decide which rows each user can see or change.
-- "anon" (not signed in) gets nothing — the app requires a login for everything.

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;

-- ref_counters is only touched by the security-definer trigger
revoke all on public.ref_counters from authenticated;
