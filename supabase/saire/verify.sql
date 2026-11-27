-- =====================================================================================
-- SAIRE verification (READ-ONLY). Run after 001 and 002. Changes nothing.
-- =====================================================================================

-- 1. Expected SAIRE tables exist, and each has row level security ON. Expect 4 rows, all rls_enabled = true.
select c.relname as table, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'saire' and c.relkind = 'r'
order by 1;

-- 2. Policies. Expect: profiles 2, investigations 4, investigation_members 4, collab_sessions 3.
select tablename, count(*) as policies from pg_policies where schemaname = 'saire' group by 1 order by 1;

-- 3. Functions. Expect: current_account_type, is_investigation_lead, is_investigation_member, is_team,
--    is_team_user, register_reader, add_creator_as_lead, set_updated_at.
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'saire' order by 1;

-- 4. SAIRE did not create anything outside its schema. Expect 0 rows: no SAIRE-named objects in public.
select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname ilike '%saire%';

-- 5. Nothing was added to auth.users (no SAIRE triggers on the shared sign-in table). Expect 0 rows.
select tgname from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal and tgname ilike '%saire%';

-- 6. anon (signed-out) role has no access to SAIRE tables. Expect 0 rows.
select table_name, privilege_type from information_schema.role_table_grants
where table_schema = 'saire' and grantee = 'anon';

-- 7. After provisioning: the two team accounts. Expect 2 rows with account_type = team.
select username, account_type, display_name from saire.profiles order by username;
