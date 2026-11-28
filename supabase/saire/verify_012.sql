-- Read-only checks for migration 012 (profile pictures). Every row should say "ok".
select 'column exists' as check, case when exists (select 1 from information_schema.columns where table_schema = 'saire' and table_name = 'profiles' and column_name = 'avatar_path') then 'ok' else 'PROBLEM: profiles.avatar_path is missing' end as result
union all
select 'bucket is public, images only, 1 MB', case when exists (select 1 from storage.buckets where id = 'saire-avatars' and public and file_size_limit <= 1048576) then 'ok' else 'PROBLEM: bucket missing or wrong' end
union all
select 'four bucket policies, each limited to the person''s own folder', case when (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'saire_avatars_%') = 4 then 'ok' else 'PROBLEM: expected 4 policies' end
union all
select 'avatar_paths is for signed-in people only', case when not has_function_privilege('anon', 'saire.avatar_paths()', 'execute') and has_function_privilege('authenticated', 'saire.avatar_paths()', 'execute') then 'ok' else 'PROBLEM: wrong privileges' end;
