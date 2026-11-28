-- =====================================================================================
-- OPTIONAL (Option A). NOT part of the normal run order. Run it yourself after reviewing.
-- This REPLACES the earlier version of this file (which checked app metadata and did not work).
--
-- WHY THIS EXISTS
--   Margin has a trigger on the shared sign-in table (auth.users): `on_auth_user_created`, which runs
--   `public.handle_new_user()`. That function:
--     1. refuses ANY new account once Margin has two users ("Margin is limited to two users"), and
--     2. creates a Margin profile + subject rows for every new account.
--   Margin already has two users, so SAIRE's team accounts cannot be created while it is in place.
--
-- WHAT WENT WRONG WITH THE FIRST VERSION
--   It looked for app metadata on the new row, but Supabase writes that AFTER the row is inserted, so the
--   trigger never saw it and still refused the account (Postgres log: P0001 then HTTP 500).
--
-- WHAT THIS VERSION DOES
--   1. Creates a tiny SAIRE-owned table, saire.reserved_accounts, listing the exact email addresses that
--      belong to SAIRE. Only the admin (service role) can write to it. Nobody else has any access.
--   2. Changes ONE Margin object, `public.handle_new_user()`: it adds a single early return at the top.
--      If the new account's email is on the SAIRE list, the function returns straight away.
--      Everything else in the function is left exactly as it was, so Margin sign-ups behave exactly as
--      before (two-user cap and profile creation unchanged), and SAIRE accounts get no Margin rows and do
--      not count toward Margin's cap.
--
-- WHY THIS CANNOT BE ABUSED TO BYPASS MARGIN'S CAP
--   The list can only be edited with the admin key, and it holds just the two team addresses
--   (<name>@team.saire.invalid, a domain that cannot receive email).
--
-- LIMITS
--   It only helps accounts an administrator creates on purpose (the team accounts). Public sign-ups,
--   such as future Reader registration, are not on the list and would still hit Margin's trigger.
--   To add another team member later, add their address to saire.reserved_accounts first.
--
-- ROLLBACK
--   Re-create public.handle_new_user() without the early-return block (the original text is the function
--   body below minus the `if exists (...) then return new; end if;` lines), and `drop table
--   saire.reserved_accounts;`.
-- =====================================================================================

begin;

create table if not exists saire.reserved_accounts (
  email text primary key check (email = lower(email))
);

alter table saire.reserved_accounts enable row level security;   -- no policies: nobody but the admin role can touch it
revoke all on saire.reserved_accounts from public, anon, authenticated;
grant all on saire.reserved_accounts to service_role;

insert into saire.reserved_accounts (email) values
  ('rajen@team.saire.invalid'),
  ('huzayfa@team.saire.invalid')
on conflict do nothing;

create or replace function public.handle_new_user()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  -- SAIRE team accounts are created by an administrator and live in the `saire` schema. Leave them alone.
  if exists (select 1 from saire.reserved_accounts r where r.email = lower(new.email)) then
    return new;
  end if;

  if (select count(*) from public.profiles) >= 2 then
    raise exception 'Margin is limited to two users';
  end if;

  insert into public.profiles (id, display_name, public_tag)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    upper(left(split_part(new.email, '@', 1), 2))
  );

  insert into public.user_subjects (user_id, subject_id)
  select new.id, id from public.subjects;

  return new;
end;
$function$;

commit;

-- CHECK (read-only). Expect true:
--   select pg_get_functiondef('public.handle_new_user()'::regprocedure) like '%reserved_accounts%' as guard_present;
