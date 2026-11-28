-- =====================================================================================
-- SAIRE Team & Collaboration verification (READ-ONLY). Run after 008_team.sql. Changes nothing.
-- =====================================================================================

-- 1. Everyone has a role, and there is at least one active administrator. Expect 0 rows from the first query and >= 1 from the second.
select id, username from saire.profiles where account_type = 'team' and (team_role is null or active is null);
select id, username, team_role from saire.profiles where account_type = 'team' and active and team_role = 'admin';

-- 2. The role helpers exist and are not callable by the signed-out role. Expect 8 rows, all anon_can_execute = false.
select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_can_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'saire' and p.proname in ('my_role', 'is_admin', 'is_editor', 'can_write', 'is_team_user', 'team_members', 'set_team_role', 'password_changed') order by 1;

-- 3. A viewer's writes are refused on every SAIRE table: a restrictive insert, update and delete guard on each. Expect a multiple of 3 rows, none missing (about 25 tables x 3).
select tablename, count(*) as guards from pg_policies
where schemaname = 'saire' and policyname like '%\_guard\_%' and permissive = 'RESTRICTIVE' group by tablename order by 1;

-- 4. The repository bucket has the same guard, and it ignores every other bucket. Expect 3 rows.
select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'saire_repository_guard_%' order by 1;

-- 5. Only editors and admins can approve or publish: the trigger and the review policy exist. Expect 1 row each.
select tgname from pg_trigger where tgname = 'articles_guard' and not tgisinternal;
select policyname from pg_policies where schemaname = 'saire' and tablename = 'article_reviews' and policyname = 'article_reviews_guard_decide';

-- 6. Notifications: RLS on, a person sees only their own, and can only change read_at. Expect true; 1 select policy mentioning user_id; update grant on read_at only.
select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'saire' and c.relname = 'notifications';
select qual from pg_policies where schemaname = 'saire' and tablename = 'notifications' and cmd = 'SELECT';
select column_name from information_schema.column_privileges where table_schema = 'saire' and table_name = 'notifications' and grantee = 'authenticated' and privilege_type = 'UPDATE';

-- 7. The signed-out role has no access to notifications. Expect 0 rows.
select privilege_type from information_schema.role_table_grants where table_schema = 'saire' and grantee = 'anon' and table_name = 'notifications';
