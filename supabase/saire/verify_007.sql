-- =====================================================================================
-- SAIRE Article Studio verification (READ-ONLY). Run after 007_articles.sql. Changes nothing.
-- =====================================================================================

-- 1. The 5 tables exist with row level security ON. Expect 5 rows, all rls_enabled = true.
select c.relname as table, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'saire' and c.relkind = 'r'
  and c.relname in ('articles', 'article_versions', 'article_comments', 'article_reviews', 'article_claims') order by 1;

-- 2. Every policy requires a team account. Expect 0 rows.
select tablename, policyname from pg_policies
where schemaname = 'saire' and tablename in ('articles', 'article_versions', 'article_comments', 'article_reviews', 'article_claims')
  and coalesce(qual, '') not like '%is_team%' and coalesce(with_check, '') not like '%is_team%';

-- 3. Versions can never be edited or deleted by a person. Expect only 'select' and 'insert' policies on article_versions (2 rows).
select policyname, cmd from pg_policies where schemaname = 'saire' and tablename = 'article_versions' order by 1;
select privilege_type from information_schema.role_table_grants where table_schema = 'saire' and grantee = 'authenticated' and table_name = 'article_versions' order by 1;

-- 4. Only the author can delete an article. Expect 1 row whose qual mentions created_by.
select qual from pg_policies where schemaname = 'saire' and tablename = 'articles' and cmd = 'DELETE';

-- 5. Status values are the editorial workflow. Expect 0 rows.
select id, status from saire.articles where status not in ('idea', 'outline', 'drafting', 'review', 'revision', 'approved', 'published');

-- 6. The signed-out role has no access. Expect 0 rows.
select table_name from information_schema.role_table_grants
where table_schema = 'saire' and grantee = 'anon' and table_name in ('articles', 'article_versions', 'article_comments', 'article_reviews', 'article_claims');
