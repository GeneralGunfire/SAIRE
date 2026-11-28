-- =====================================================================================
-- SAIRE Settings verification (READ-ONLY). Run after 009_settings.sql. Changes nothing.
-- =====================================================================================

-- 1. Both tables exist with row level security ON. Expect 2 rows, both rls_enabled = true.
select c.relname as table, c.relrowsecurity as rls_enabled from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'saire' and c.relkind = 'r' and c.relname in ('user_settings', 'workspace_settings') order by 1;

-- 2. There is exactly one workspace row. Expect 1.
select count(*) from saire.workspace_settings;

-- 3. Only an administrator can change workspace settings; any team member can read them. Expect an UPDATE policy whose qual mentions is_admin.
select cmd, qual from pg_policies where schemaname = 'saire' and tablename = 'workspace_settings' order by cmd;

-- 4. A person can only reach their own settings row. Expect 1 policy mentioning user_id = auth.uid().
select qual from pg_policies where schemaname = 'saire' and tablename = 'user_settings';

-- 5. The signed-out role has no access. Expect 0 rows.
select table_name, privilege_type from information_schema.role_table_grants
where table_schema = 'saire' and grantee = 'anon' and table_name in ('user_settings', 'workspace_settings');
