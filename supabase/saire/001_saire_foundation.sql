-- =====================================================================================
-- SAIRE database foundation  (001)
--
-- STATUS: PROPOSED. NOT EXECUTED. Review before running.
--
-- This Supabase project is shared with Margin (a separate application).
-- Everything below lives in its OWN schema, `saire`. It does not touch the `public`
-- schema, the `auth` schema, `storage`, or any other schema used by Margin.
--
-- OBJECTS CREATED (all inside schema `saire`):
--   schema    saire
--   type      saire.account_type            ('reader' | 'team')
--   table     saire.profiles                one row per SAIRE account (links to auth.users)
--   function  saire.register_reader()       lets a signed-in user create their OWN reader profile
--   function  saire.current_account_type()  helper used by policies
--   function  saire.is_team()               helper used by policies
--   policies  on saire.profiles             own-row read; own display_name update
--
-- OBJECTS MODIFIED OUTSIDE `saire`:  NONE.
--   * No triggers on auth.users (a trigger there would also fire for Margin sign-ups).
--   * No changes to default privileges, extensions, policies or storage.
--
-- HOW ISOLATION WORKS (names alone are not isolation):
--   1. Separate schema, with privileges revoked from everyone and granted back narrowly.
--   2. Row Level Security on every SAIRE table. A person who only has a Margin account has no
--      row in saire.profiles, so every SAIRE policy denies them, even though they share
--      the same auth.users table.
--   3. Account type (reader/team) is stored in saire.profiles and can only be set by
--      register_reader() (always 'reader') or by an administrator. Users cannot promote themselves.
--
-- ONE MANUAL STEP (dashboard, additive): to let the API reach this schema, add `saire` to
--   Project Settings -> Data API -> "Exposed schemas". This does not change anything Margin uses.
-- =====================================================================================

begin;

create schema if not exists saire;

-- Lock the schema down first, then grant back only what SAIRE needs.
revoke all on schema saire from public, anon;
grant usage on schema saire to authenticated;

do $$ begin
  create type saire.account_type as enum ('reader', 'team');
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------------
-- Profiles: one row per SAIRE account.
-- ---------------------------------------------------------------------------------
create table if not exists saire.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  account_type  saire.account_type not null default 'reader',
  display_name  text check (char_length(display_name) <= 120),
  created_at    timestamptz not null default now()
);

alter table saire.profiles enable row level security;

revoke all on saire.profiles from public, anon, authenticated;
grant select on saire.profiles to authenticated;
grant update (display_name) on saire.profiles to authenticated;  -- column-level: cannot edit account_type

-- ---------------------------------------------------------------------------------
-- Helpers (SECURITY DEFINER so policies on other SAIRE tables can use them safely).
-- search_path is pinned to avoid hijacking.
-- ---------------------------------------------------------------------------------
create or replace function saire.current_account_type()
returns saire.account_type
language sql stable security definer set search_path = ''
as $$ select account_type from saire.profiles where id = auth.uid() $$;

create or replace function saire.is_team()
returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select account_type = 'team' from saire.profiles where id = auth.uid()), false) $$;

-- A signed-in user creates their OWN reader profile. Always 'reader'. Idempotent.
create or replace function saire.register_reader(p_display_name text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  insert into saire.profiles (id, account_type, display_name)
  values (auth.uid(), 'reader', nullif(left(p_display_name, 120), ''))
  on conflict (id) do nothing;
end $$;

revoke all on function saire.current_account_type(), saire.is_team(), saire.register_reader(text) from public, anon;
grant execute on function saire.current_account_type(), saire.is_team(), saire.register_reader(text) to authenticated;

-- ---------------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------------
drop policy if exists profiles_select_own on saire.profiles;
create policy profiles_select_own on saire.profiles
  for select to authenticated
  using (id = auth.uid());

drop policy if exists profiles_update_own on saire.profiles;
create policy profiles_update_own on saire.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- No INSERT or DELETE policy for users: profiles are created via register_reader(),
-- team profiles are created by an administrator (service role / SQL editor).

commit;

-- =====================================================================================
-- CREATING A TEAM ACCOUNT (administrator only, run manually in the SQL editor):
--   insert into saire.profiles (id, account_type, display_name)
--   values ('<auth user uuid>', 'team', '<name>');
--
-- ROLLBACK (removes ONLY SAIRE objects; run only if you want to undo this migration):
--   drop schema saire cascade;
-- =====================================================================================
