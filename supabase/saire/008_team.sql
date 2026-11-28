-- =====================================================================================
-- SAIRE 008: Team & Collaboration
--
--   * roles       profiles.team_role: viewer (read only), researcher, editor (also approves and publishes), admin (also manages
--                 accounts and workspace settings). Enforced in the database: a viewer's writes are refused on every SAIRE table.
--   * accounts    profiles.active (an inactive account is not a team account to any policy) and must_change_password.
--   * directory   team_members() for the Team page; set_team_role(); password_changed().
--   * alerts      notifications (in-app only: there is no email channel).
--   * tasks       investigation_notes.assignee and due_date, so a follow-up can be given to a person.
--
-- Run after 007. Safe to re-run. Touches only schema saire (and storage policies that only match the saire-repository bucket).
-- Never edit this file once it has been run.
--
-- The first administrator: if no admin exists, the EARLIEST team account is made admin below. Check that it is the right person
-- (select id, username, team_role from saire.profiles where account_type = 'team') and change it if not:
--   update saire.profiles set team_role = 'admin' where username = '<name>';
--
-- Rollback (only if nothing depends on it):
--   drop table saire.notifications;
--   alter table saire.investigation_notes drop column assignee, drop column due_date;
--   (then drop the *_guard_* policies, the functions below, and the three new profiles columns)
-- =====================================================================================

begin;

alter table saire.profiles
  add column if not exists team_role text not null default 'researcher' check (team_role in ('admin', 'editor', 'researcher', 'viewer')),
  add column if not exists active boolean not null default true,
  add column if not exists must_change_password boolean not null default false;

update saire.profiles set team_role = 'admin'
where id = (select id from saire.profiles where account_type = 'team' order by created_at asc limit 1)
  and not exists (select 1 from saire.profiles where team_role = 'admin' and account_type = 'team');

-- ---------------------------------------------------------------------------------
-- Who is who. An inactive account is no longer a team account to ANY policy.
-- ---------------------------------------------------------------------------------
create or replace function saire.is_team()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select account_type = 'team' and active from saire.profiles where id = auth.uid()), false) $$;

create or replace function saire.my_role()
returns text language sql stable security definer set search_path = ''
as $$ select case when account_type = 'team' and active then team_role end from saire.profiles where id = auth.uid() $$;

create or replace function saire.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(saire.my_role() = 'admin', false) $$;

create or replace function saire.is_editor()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(saire.my_role() in ('admin', 'editor'), false) $$;

create or replace function saire.can_write()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(saire.my_role() in ('admin', 'editor', 'researcher'), false) $$;

create or replace function saire.is_team_user(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select saire.is_team() and exists (select 1 from saire.profiles where id = p_user and account_type = 'team' and active) $$;

-- The people of the team. Others' roles are visible to every team member; whether someone still has to change their
-- password is visible only to an administrator.
create or replace function saire.team_members()
returns table (id uuid, display_name text, username text, team_role text, active boolean, must_change_password boolean, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.display_name, p.username, p.team_role, p.active,
         case when saire.is_admin() then p.must_change_password else null end, p.created_at
  from saire.profiles p where p.account_type = 'team' and saire.is_team()
$$;

-- team_directory keeps working for everything that already calls it, and now lists active people only.
create or replace function saire.team_directory()
returns table (id uuid, display_name text, username text)
language sql stable security definer set search_path = ''
as $$ select p.id, p.display_name, p.username from saire.profiles p where p.account_type = 'team' and p.active and saire.is_team() $$;

create or replace function saire.set_team_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_old text;
begin
  if not saire.is_admin() then raise exception 'Only an administrator can change roles.'; end if;
  if p_role not in ('admin', 'editor', 'researcher', 'viewer') then raise exception 'Unknown role.'; end if;
  select team_role into v_old from saire.profiles where id = p_user and account_type = 'team';
  if v_old is null then raise exception 'That person was not found.'; end if;
  if v_old = 'admin' and p_role <> 'admin'
     and (select count(*) from saire.profiles where account_type = 'team' and active and team_role = 'admin') <= 1 then
    raise exception 'There must always be at least one active administrator.';
  end if;
  update saire.profiles set team_role = p_role where id = p_user;
end $$;

-- Called by the person after they set a new password themselves.
create or replace function saire.password_changed()
returns void language sql security definer set search_path = ''
as $$ update saire.profiles set must_change_password = false where id = auth.uid() $$;

revoke all on function saire.my_role(), saire.is_admin(), saire.is_editor(), saire.can_write(), saire.is_team_user(uuid), saire.team_members(),
  saire.set_team_role(uuid, text), saire.password_changed() from public, anon;
grant execute on function saire.my_role(), saire.is_admin(), saire.is_editor(), saire.can_write(), saire.is_team_user(uuid), saire.team_members(),
  saire.set_team_role(uuid, text), saire.password_changed() to authenticated;

-- ---------------------------------------------------------------------------------
-- A viewer can read everything and write nothing. These are RESTRICTIVE policies: they are ANDed with the existing ones,
-- so nothing already in place needs to change. Tables that do not exist in this project are skipped.
-- ---------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'investigations', 'investigation_members', 'research_questions', 'question_sources', 'findings', 'finding_sources',
    'investigation_notes', 'note_links', 'investigation_documents', 'document_sources', 'document_findings', 'sources',
    'investigation_sources', 'source_relations', 'ai_conversations', 'ai_messages', 'activity',
    'datasets', 'analyses', 'investigation_datasets',
    'articles', 'article_versions', 'article_comments', 'article_reviews', 'article_claims']
  loop
    if to_regclass('saire.' || t) is null then continue; end if;
    execute format('drop policy if exists %I on saire.%I', t || '_guard_ins', t);
    execute format('create policy %I on saire.%I as restrictive for insert to authenticated with check (saire.can_write())', t || '_guard_ins', t);
    execute format('drop policy if exists %I on saire.%I', t || '_guard_upd', t);
    execute format('create policy %I on saire.%I as restrictive for update to authenticated using (saire.can_write()) with check (saire.can_write())', t || '_guard_upd', t);
    execute format('drop policy if exists %I on saire.%I', t || '_guard_del', t);
    execute format('create policy %I on saire.%I as restrictive for delete to authenticated using (saire.can_write())', t || '_guard_del', t);
  end loop;
end $$;

-- Files in the repository bucket: same rule. The condition is true for every other bucket, so nothing else is affected.
drop policy if exists saire_repository_guard_ins on storage.objects;
create policy saire_repository_guard_ins on storage.objects as restrictive for insert to authenticated with check (bucket_id <> 'saire-repository' or saire.can_write());
drop policy if exists saire_repository_guard_upd on storage.objects;
create policy saire_repository_guard_upd on storage.objects as restrictive for update to authenticated using (bucket_id <> 'saire-repository' or saire.can_write());
drop policy if exists saire_repository_guard_del on storage.objects;
create policy saire_repository_guard_del on storage.objects as restrictive for delete to authenticated using (bucket_id <> 'saire-repository' or saire.can_write());

-- Only an editor or administrator can approve, ask for changes, or publish.
drop policy if exists article_reviews_guard_decide on saire.article_reviews;
create policy article_reviews_guard_decide on saire.article_reviews as restrictive for insert to authenticated
  with check (decision = 'requested' or saire.is_editor());

create or replace function saire.articles_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('approved', 'published') and not saire.is_editor() then
    raise exception 'Only an editor can approve or publish an article.';
  end if;
  return new;
end $$;
drop trigger if exists articles_guard on saire.articles;
create trigger articles_guard before update on saire.articles for each row execute function saire.articles_guard();

-- ---------------------------------------------------------------------------------
-- Tasks: a follow-up can be given to someone, with a date
-- ---------------------------------------------------------------------------------
alter table saire.investigation_notes
  add column if not exists assignee uuid references auth.users (id) on delete set null,
  add column if not exists due_date date;
create index if not exists investigation_notes_assignee_idx on saire.investigation_notes (assignee) where assignee is not null and not done;

-- ---------------------------------------------------------------------------------
-- Notifications (in-app)
-- ---------------------------------------------------------------------------------
create table if not exists saire.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,   -- who it is for
  actor_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (char_length(kind) <= 60),
  title       text not null check (char_length(title) <= 200),
  body        text check (char_length(body) <= 1000),
  link        text check (char_length(link) <= 300),                          -- an in-app path, e.g. /team/studio/<id>
  entity_kind text,
  entity_id   uuid,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_user_idx on saire.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on saire.notifications (user_id) where read_at is null;

revoke all on saire.notifications from public, anon, authenticated;
grant select, delete, insert on saire.notifications to authenticated;
grant update (read_at) on saire.notifications to authenticated;   -- a person can only mark their own as read
alter table saire.notifications enable row level security;

drop policy if exists notifications_select on saire.notifications;
create policy notifications_select on saire.notifications for select to authenticated using (user_id = auth.uid() and saire.is_team());
drop policy if exists notifications_update on saire.notifications;
create policy notifications_update on saire.notifications for update to authenticated using (user_id = auth.uid() and saire.is_team()) with check (user_id = auth.uid());
drop policy if exists notifications_delete on saire.notifications;
create policy notifications_delete on saire.notifications for delete to authenticated using (user_id = auth.uid() and saire.is_team());
drop policy if exists notifications_insert on saire.notifications;
create policy notifications_insert on saire.notifications for insert to authenticated
  with check (saire.can_write() and actor_id = auth.uid() and user_id <> auth.uid() and saire.is_team_user(user_id));

grant all on saire.notifications to service_role;

commit;
