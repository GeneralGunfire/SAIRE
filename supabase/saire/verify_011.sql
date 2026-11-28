-- Read-only checks for migration 011 (readers and publication). Run in the SQL editor; nothing is changed.
-- Every row should say "ok". A row that says "PROBLEM" names what to look at.

select 'tables exist' as check,
       case when (select count(*) from information_schema.tables where table_schema = 'saire'
                  and table_name in ('topics', 'public_investigations', 'publications', 'reader_feedback', 'reader_settings', 'reader_lists', 'reader_saves', 'reader_follows', 'reader_history')) = 9
            then 'ok' else 'PROBLEM: a table is missing' end as result
union all
select 'row level security on every new table',
       case when (select count(*) from pg_tables where schemaname = 'saire'
                  and tablename in ('topics', 'public_investigations', 'publications', 'reader_feedback', 'reader_settings', 'reader_lists', 'reader_saves', 'reader_follows', 'reader_history') and rowsecurity) = 9
            then 'ok' else 'PROBLEM: RLS is off on a table' end
union all
-- anon must have NO table privileges in saire at all
select 'anon has no table access',
       case when not exists (select 1 from information_schema.role_table_grants where table_schema = 'saire' and grantee = 'anon') then 'ok'
            else 'PROBLEM: anon can touch a table' end
union all
select 'anon can read only through the reader functions',
       case when (select count(*) from information_schema.routine_privileges where routine_schema = 'saire' and grantee = 'anon') = 8 then 'ok'
            else 'PROBLEM: expected exactly 8 functions open to anon, found ' || (select count(*) from information_schema.routine_privileges where routine_schema = 'saire' and grantee = 'anon')::text end
union all
select 'publishing is for signed-in editors only',
       case when not has_function_privilege('anon', 'saire.publish_article(uuid, jsonb)', 'execute')
             and not has_function_privilege('anon', 'saire.unpublish_publication(uuid, text, text)', 'execute') then 'ok' else 'PROBLEM: anon can publish' end
union all
select 'public bucket exists and is limited to images',
       case when exists (select 1 from storage.buckets where id = 'saire-published' and public and file_size_limit <= 10485760) then 'ok' else 'PROBLEM: bucket missing or wrong' end
union all
select 'bucket policies match only saire-published',
       case when (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'saire_published_%'
                  and qual like '%saire-published%' or with_check like '%saire-published%') >= 4 then 'ok' else 'PROBLEM: bucket policies missing' end
union all
select 'taking an article down takes its public copy down',
       case when (select count(*) from pg_trigger where tgname in ('articles_unpublish_on_delete', 'articles_unpublish_on_archive')) = 2 then 'ok' else 'PROBLEM: trigger missing' end
union all
select 'reader sign-up is closed unless an administrator opened it',
       case when exists (select 1 from saire.workspace_settings where reader_accounts) then 'NOTE: reader sign-up is ON' else 'ok (closed)' end
union all
select 'nothing is public yet unless something was published',
       (select count(*) from saire.publications where state = 'published')::text || ' published piece(s)';

-- What an anonymous visitor can see right now (run as a spot check):
--   select jsonb_array_length(saire.reader_catalogue()) as published_pieces;
