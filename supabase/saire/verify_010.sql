-- =====================================================================================
-- SAIRE Story format verification (READ-ONLY). Run after 010_stories.sql. Changes nothing.
-- =====================================================================================

-- 1. The new columns exist. Expect 3 rows on articles (format, pages, design) and 2 on article_versions (pages, design).
select table_name, column_name from information_schema.columns
where table_schema = 'saire' and ((table_name = 'articles' and column_name in ('format', 'pages', 'design')) or (table_name = 'article_versions' and column_name in ('pages', 'design')))
order by 1, 2;

-- 2. Every existing article is still a document. Expect 0 rows.
select id from saire.articles where format <> 'document' and pages is null;

-- 3. article_assets has row level security ON and every policy requires a team account. Expect true, then 0 rows.
select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'saire' and c.relname = 'article_assets';
select policyname from pg_policies where schemaname = 'saire' and tablename = 'article_assets' and permissive = 'PERMISSIVE' and coalesce(qual, '') not like '%is_team%' and coalesce(with_check, '') not like '%is_team%';

-- 4. A viewer's writes are refused. Expect 2 restrictive policies (insert and delete).
select policyname, cmd from pg_policies where schemaname = 'saire' and tablename = 'article_assets' and permissive = 'RESTRICTIVE' order by 1;

-- 5. Deleting an article deletes its picture records. Expect 1 row with delete_rule = CASCADE.
select rc.delete_rule from information_schema.referential_constraints rc
join information_schema.table_constraints tc on tc.constraint_name = rc.constraint_name and tc.constraint_schema = rc.constraint_schema
where tc.table_schema = 'saire' and tc.table_name = 'article_assets' and tc.constraint_type = 'FOREIGN KEY' and rc.delete_rule = 'CASCADE';

-- 6. The signed-out role has no access. Expect 0 rows.
select privilege_type from information_schema.role_table_grants where table_schema = 'saire' and grantee = 'anon' and table_name = 'article_assets';
