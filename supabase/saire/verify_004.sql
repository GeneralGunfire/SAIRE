-- =====================================================================================
-- SAIRE research system verification (READ-ONLY). Run after 004_research.sql. Changes nothing.
-- =====================================================================================

-- 1. The 14 new tables exist and every one has row level security ON. Expect 14 rows, all rls_enabled = true.
select c.relname as table, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'saire' and c.relkind = 'r'
  and c.relname in ('sources', 'investigation_sources', 'research_questions', 'question_sources', 'findings', 'finding_sources',
                    'investigation_notes', 'investigation_documents', 'document_sources', 'document_findings', 'source_relations',
                    'ai_conversations', 'ai_messages', 'activity')
order by 1;

-- 2. Every policy requires a team account. Expect 0 rows (no policy without saire.is_team()).
select tablename, policyname from pg_policies
where schemaname = 'saire'
  and tablename in ('sources', 'investigation_sources', 'research_questions', 'question_sources', 'findings', 'finding_sources',
                    'investigation_notes', 'investigation_documents', 'document_sources', 'document_findings', 'source_relations',
                    'ai_conversations', 'ai_messages', 'activity')
  and coalesce(qual, '') not like '%is_team%' and coalesce(with_check, '') not like '%is_team%';

-- 3. Investigation statuses are all in the new lifecycle. Expect 0 rows.
select id, status from saire.investigations
where status not in ('proposed', 'active', 'researching', 'analysis', 'writing', 'review', 'completed', 'archived');

-- 4. The storage bucket is private, and its policies only match it. Expect 1 row (public = false) and 4 policies.
select id, public, file_size_limit from storage.buckets where id = 'saire-repository';
select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'saire_repository_%' order by 1;

-- 5. The signed-out and Reader roles have no access to the new tables. Expect 0 rows.
select table_name, privilege_type from information_schema.role_table_grants
where table_schema = 'saire' and grantee = 'anon'
  and table_name in ('sources', 'findings', 'research_questions', 'investigation_notes', 'ai_messages', 'activity');

-- 6. The helper functions exist and are not callable by anon. Expect team_directory and rename_tag, both with anon_can_execute = false.
select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_can_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'saire' and p.proname in ('team_directory', 'rename_tag') order by 1;

-- 7. Nothing was created outside SAIRE's schema and bucket. Expect 0 rows: no SAIRE-named tables in public.
select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('sources', 'findings', 'research_questions', 'investigation_notes', 'activity');
