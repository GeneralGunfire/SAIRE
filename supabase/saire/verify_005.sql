-- =====================================================================================
-- SAIRE Data & Statistics verification (READ-ONLY). Run after 005_data.sql. Changes nothing.
-- =====================================================================================

-- 1. The 4 new tables exist and every one has row level security ON. Expect 4 rows, all rls_enabled = true.
select c.relname as table, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'saire' and c.relkind = 'r'
  and c.relname in ('datasets', 'analyses', 'investigation_datasets', 'recent_items')
order by 1;

-- 2. Every policy on them requires a team account (recent_items is also limited to the owner). Expect 0 rows.
select tablename, policyname from pg_policies
where schemaname = 'saire' and tablename in ('datasets', 'analyses', 'investigation_datasets', 'recent_items')
  and coalesce(qual, '') not like '%is_team%' and coalesce(with_check, '') not like '%is_team%';

-- 3. Deleting a dataset removes its analyses and investigation links (and only those). Expect 2 rows, both delete_rule = CASCADE.
select tc.table_name, rc.delete_rule
from information_schema.referential_constraints rc
join information_schema.table_constraints tc on tc.constraint_name = rc.constraint_name and tc.constraint_schema = rc.constraint_schema
join information_schema.constraint_column_usage ccu on ccu.constraint_name = rc.unique_constraint_name and ccu.constraint_schema = rc.unique_constraint_schema
where tc.table_schema = 'saire' and ccu.table_name = 'datasets' and tc.table_name in ('analyses', 'investigation_datasets');

-- 4. The signed-out role has no access. Expect 0 rows.
select table_name, privilege_type from information_schema.role_table_grants
where table_schema = 'saire' and grantee = 'anon' and table_name in ('datasets', 'analyses', 'investigation_datasets', 'recent_items');

-- 5. touch_investigation() no longer reads NEW on delete. Expect 1 row containing 'tg_op'.
select p.proname, position('tg_op' in lower(pg_get_functiondef(p.oid))) > 0 as handles_delete
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'saire' and p.proname = 'touch_investigation';

-- 6. Data files live in the existing private bucket under datasets/. Expect public = false.
select id, public from storage.buckets where id = 'saire-repository';
