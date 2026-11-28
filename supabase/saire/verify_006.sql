-- =====================================================================================
-- SAIRE Analysis & Notes verification (READ-ONLY). Run after 006_notes.sql. Changes nothing.
-- =====================================================================================

-- 1. investigation_id is optional and the new columns exist. Expect 5 rows (investigation_id is_nullable = YES; content, tags, pinned, archived present).
select column_name, is_nullable, data_type
from information_schema.columns
where table_schema = 'saire' and table_name = 'investigation_notes' and column_name in ('investigation_id', 'content', 'tags', 'pinned', 'archived')
order by 1;

-- 2. Every existing note survived. Expect 0 rows (no note lost its body or its owner).
select id from saire.investigation_notes where body is null or created_by is null;

-- 3. note_links has row level security ON and every policy requires a team account. Expect true, then 0 rows.
select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'saire' and c.relname = 'note_links';
select policyname from pg_policies where schemaname = 'saire' and tablename = 'note_links' and coalesce(qual, '') not like '%is_team%' and coalesce(with_check, '') not like '%is_team%';

-- 4. Deleting a note deletes its links. Expect 1 row with delete_rule = CASCADE.
select rc.delete_rule from information_schema.referential_constraints rc
join information_schema.table_constraints tc on tc.constraint_name = rc.constraint_name and tc.constraint_schema = rc.constraint_schema
where tc.table_schema = 'saire' and tc.table_name = 'note_links' and tc.constraint_type = 'FOREIGN KEY' and rc.delete_rule = 'CASCADE';

-- 5. The signed-out role has no access. Expect 0 rows.
select privilege_type from information_schema.role_table_grants where table_schema = 'saire' and grantee = 'anon' and table_name = 'note_links';
