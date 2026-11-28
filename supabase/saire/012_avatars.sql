-- =====================================================================================
-- SAIRE profile pictures  (012)
--
-- STATUS: PROPOSED. NOT EXECUTED. Run it yourself in the SQL editor AFTER 011. Never edit it once run.
--
-- WHAT THIS ADDS (everything is in schema `saire`, plus one SAIRE-only storage bucket):
--   profiles.avatar_path   the picture's path in the bucket; a person can change only their own
--   avatar_paths()         team members' picture paths (team only), so the workspace can show everyone's picture
--   bucket saire-avatars   PUBLIC, images only, 1 MB; a person can write only inside their own folder
--
-- NOTHING OUTSIDE `saire` IS TOUCHED except the new bucket and policies that match only that bucket id.
-- Pictures are shown to the team in the workspace and to a signed-in reader in their own header. A reader's picture is never
-- listed anywhere else. File names are random, so a picture's address cannot be guessed from a person's id.
--
-- ROLLBACK:  alter table saire.profiles drop column avatar_path;  drop function saire.avatar_paths();
--            drop the four saire_avatars_* policies on storage.objects; delete from storage.buckets where id = 'saire-avatars';
-- =====================================================================================

begin;

alter table saire.profiles
  add column if not exists avatar_path text check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$');

-- A person may set only their own picture. The existing policy (profiles_update_own) already limits updates to their own row.
grant update (avatar_path) on saire.profiles to authenticated;

create or replace function saire.avatar_paths()
returns table (id uuid, avatar_path text)
language sql stable security definer set search_path = ''
as $$ select p.id, p.avatar_path from saire.profiles p where p.account_type = 'team' and p.active and p.avatar_path is not null and saire.is_team() $$;
revoke all on function saire.avatar_paths() from public, anon;
grant execute on function saire.avatar_paths() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('saire-avatars', 'saire-avatars', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- The first folder in the path must be the person's own id.
drop policy if exists saire_avatars_select on storage.objects;
create policy saire_avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'saire-avatars' and (storage.foldername(name))[1] = auth.uid()::text and saire.has_account());
drop policy if exists saire_avatars_insert on storage.objects;
create policy saire_avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'saire-avatars' and (storage.foldername(name))[1] = auth.uid()::text and saire.has_account());
drop policy if exists saire_avatars_update on storage.objects;
create policy saire_avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'saire-avatars' and (storage.foldername(name))[1] = auth.uid()::text and saire.has_account())
  with check (bucket_id = 'saire-avatars' and (storage.foldername(name))[1] = auth.uid()::text and saire.has_account());
drop policy if exists saire_avatars_delete on storage.objects;
create policy saire_avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'saire-avatars' and (storage.foldername(name))[1] = auth.uid()::text and saire.has_account());

commit;
