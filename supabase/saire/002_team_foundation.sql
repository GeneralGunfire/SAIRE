-- =====================================================================================
-- SAIRE team platform foundation  (002)
--
-- STATUS: PROPOSED. NOT EXECUTED. Review before running. Run 001 first.
--
-- Shared Supabase project: Margin (a separate app) also lives here.
-- Everything below is inside schema `saire`. Nothing in `public`, `auth`, `storage`
-- or any Margin object is created, altered or dropped. No triggers on `auth.users`.
--
-- OBJECTS CREATED / CHANGED (all in schema `saire`):
--   alter   saire.profiles           + username (unique, lowercase)   -> username-to-account mapping
--   type    saire.investigation_status, saire.member_role, saire.session_status
--   table   saire.investigations          the core unit of team work
--   table   saire.investigation_members   who can access which investigation
--   table   saire.collab_sessions         collaboration-session METADATA only (see notes)
--   function saire.set_updated_at()                trigger helper
--   function saire.is_investigation_member(uuid)   RLS helper
--   function saire.is_investigation_lead(uuid)     RLS helper
--   function saire.is_team_user(uuid)              RLS helper (is this user id a team account?)
--   function saire.add_creator_as_lead()           trigger: creator becomes lead
--   policies on every new table (RLS enabled; every policy requires a team account)
--   grants   to `authenticated` (narrow) and `service_role` (admin provisioning only)
--
-- DELIBERATELY NOT HERE: sources, evidence, datasets, notes, articles. Those modules are not
-- designed yet; they get their own migrations later, each keyed to investigations.id.
--
-- COLLABORATION SESSIONS: the existing screen-share app keeps its own session store. This table
-- only records "this investigation has/had a collaboration session" and a reference to it
-- (external_ref). It carries no recordings, annotations or notes.
-- =====================================================================================

begin;

-- ---------------------------------------------------------------------------------
-- Identity mapping: usernames (team logs in with a username, not an email).
-- The app maps username -> a synthetic internal email for Supabase Auth; this column is
-- the authoritative record of which username belongs to which auth user.
-- ---------------------------------------------------------------------------------
alter table saire.profiles add column if not exists username text;

do $$ begin
  alter table saire.profiles
    add constraint profiles_username_format check (username is null or username ~ '^[a-z0-9][a-z0-9_.-]{2,31}$');
exception when duplicate_object then null;
end $$;

create unique index if not exists profiles_username_key on saire.profiles (username) where username is not null;

-- ---------------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------------
do $$ begin create type saire.investigation_status as enum ('draft', 'active', 'paused', 'complete', 'archived');
exception when duplicate_object then null; end $$;
do $$ begin create type saire.member_role as enum ('lead', 'member');
exception when duplicate_object then null; end $$;
do $$ begin create type saire.session_status as enum ('scheduled', 'live', 'ended');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------
create table if not exists saire.investigations (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 200),
  summary     text check (char_length(summary) <= 4000),
  objectives  text check (char_length(objectives) <= 8000),
  status      saire.investigation_status not null default 'draft',
  created_by  uuid not null references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists saire.investigation_members (
  investigation_id  uuid not null references saire.investigations (id) on delete cascade,
  user_id           uuid not null references auth.users (id) on delete cascade,
  role              saire.member_role not null default 'member',
  added_at          timestamptz not null default now(),
  primary key (investigation_id, user_id)
);
create index if not exists investigation_members_user_idx on saire.investigation_members (user_id);

create table if not exists saire.collab_sessions (
  id                uuid primary key default gen_random_uuid(),
  investigation_id  uuid not null references saire.investigations (id) on delete cascade,
  title             text not null check (char_length(title) between 1 and 200),
  status            saire.session_status not null default 'scheduled',
  external_ref      text,            -- reference to the session in the screen-share service
  started_by        uuid references auth.users (id),
  started_at        timestamptz,
  ended_at          timestamptz,
  created_at        timestamptz not null default now()
);
create index if not exists collab_sessions_investigation_idx on saire.collab_sessions (investigation_id);

-- ---------------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------------
create or replace function saire.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end $$;

drop trigger if exists investigations_set_updated_at on saire.investigations;
create trigger investigations_set_updated_at before update on saire.investigations
  for each row execute function saire.set_updated_at();

create or replace function saire.is_investigation_member(p_investigation uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from saire.investigation_members
                     where investigation_id = p_investigation and user_id = auth.uid()) $$;

create or replace function saire.is_investigation_lead(p_investigation uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from saire.investigation_members
                     where investigation_id = p_investigation and user_id = auth.uid() and role = 'lead') $$;

-- Whoever creates an investigation becomes its lead (our own table, our own trigger).
create or replace function saire.add_creator_as_lead()
returns trigger language plpgsql security definer set search_path = ''
as $$ begin
  insert into saire.investigation_members (investigation_id, user_id, role)
  values (new.id, new.created_by, 'lead') on conflict do nothing;
  return new;
end $$;

drop trigger if exists investigations_add_creator on saire.investigations;
create trigger investigations_add_creator after insert on saire.investigations
  for each row execute function saire.add_creator_as_lead();

-- ---------------------------------------------------------------------------------
-- Privileges: closed by default, then opened narrowly.
-- ---------------------------------------------------------------------------------
revoke all on saire.investigations, saire.investigation_members, saire.collab_sessions from public, anon, authenticated;
revoke all on function saire.is_investigation_member(uuid), saire.is_investigation_lead(uuid) from public, anon;
grant execute on function saire.is_investigation_member(uuid), saire.is_investigation_lead(uuid) to authenticated;

grant select, insert, update, delete on saire.investigations to authenticated;
grant select, insert, update, delete on saire.investigation_members to authenticated;
grant select, insert, update on saire.collab_sessions to authenticated;

-- service_role is used ONLY by the local provisioning script (never shipped to the browser).
grant usage on schema saire to service_role;
grant all on all tables in schema saire to service_role;

-- ---------------------------------------------------------------------------------
-- Row Level Security. Every policy requires a TEAM profile first, so a Margin user or a
-- Reader account can never see any of this, even though they share auth.users.
--
-- ACCESS MODEL: SAIRE is a small team, so every team member can see and work on every investigation.
-- Membership (lead/member) decides who may delete an investigation or manage its members, and is the
-- hook for finer-grained access later without a redesign.
-- ---------------------------------------------------------------------------------
-- Helper: is this user id a team account? (profiles is own-row-only under RLS, so this needs definer rights.)
create or replace function saire.is_team_user(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from saire.profiles where id = p_user and account_type = 'team') $$;
revoke all on function saire.is_team_user(uuid) from public, anon;
grant execute on function saire.is_team_user(uuid) to authenticated;

alter table saire.investigations        enable row level security;
alter table saire.investigation_members enable row level security;
alter table saire.collab_sessions       enable row level security;

-- investigations
drop policy if exists inv_select on saire.investigations;
create policy inv_select on saire.investigations for select to authenticated using (saire.is_team());

drop policy if exists inv_insert on saire.investigations;
create policy inv_insert on saire.investigations for insert to authenticated
  with check (saire.is_team() and created_by = auth.uid());

drop policy if exists inv_update on saire.investigations;
create policy inv_update on saire.investigations for update to authenticated
  using (saire.is_team()) with check (saire.is_team());

drop policy if exists inv_delete on saire.investigations;
create policy inv_delete on saire.investigations for delete to authenticated
  using (saire.is_team() and saire.is_investigation_lead(id));

-- members: any team member can see them; only a lead can change them, and only to add TEAM accounts
drop policy if exists mem_select on saire.investigation_members;
create policy mem_select on saire.investigation_members for select to authenticated using (saire.is_team());

drop policy if exists mem_insert on saire.investigation_members;
create policy mem_insert on saire.investigation_members for insert to authenticated
  with check (saire.is_team() and saire.is_investigation_lead(investigation_id) and saire.is_team_user(user_id));

drop policy if exists mem_update on saire.investigation_members;
create policy mem_update on saire.investigation_members for update to authenticated
  using (saire.is_team() and saire.is_investigation_lead(investigation_id))
  with check (saire.is_team() and saire.is_investigation_lead(investigation_id) and saire.is_team_user(user_id));

drop policy if exists mem_delete on saire.investigation_members;
create policy mem_delete on saire.investigation_members for delete to authenticated
  using (saire.is_team() and saire.is_investigation_lead(investigation_id));

-- collaboration sessions
drop policy if exists sess_select on saire.collab_sessions;
create policy sess_select on saire.collab_sessions for select to authenticated using (saire.is_team());

drop policy if exists sess_insert on saire.collab_sessions;
create policy sess_insert on saire.collab_sessions for insert to authenticated
  with check (saire.is_team() and started_by is not distinct from auth.uid());

drop policy if exists sess_update on saire.collab_sessions;
create policy sess_update on saire.collab_sessions for update to authenticated
  using (saire.is_team()) with check (saire.is_team());

commit;

-- ROLLBACK for this migration only (keeps 001):
--   drop table saire.collab_sessions, saire.investigation_members, saire.investigations;
--   drop type saire.session_status, saire.member_role, saire.investigation_status;
--   drop function saire.is_investigation_member(uuid), saire.is_investigation_lead(uuid),
--                 saire.add_creator_as_lead(), saire.set_updated_at();
--   alter table saire.profiles drop column username;
