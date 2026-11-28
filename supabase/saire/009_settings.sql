-- =====================================================================================
-- SAIRE 009: Settings
--
--   user_settings       one row per person: how SAIRE looks and starts for them, and which alerts they want to see
--   workspace_settings  one row for the whole workspace, changeable only by an administrator:
--                         ai_enabled       Claude can be switched off for everyone (the assistant function refuses while off)
--                         strict_publish   an article cannot be published while any warning is open
--
-- Run after 008 (it uses saire.is_admin()). Safe to re-run. Touches only schema saire. Never edit once run.
-- Rollback: drop table saire.user_settings, saire.workspace_settings;
-- =====================================================================================

begin;

create table if not exists saire.user_settings (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  start_page   text not null default 'dashboard' check (start_page in ('dashboard', 'investigations', 'notes', 'studio', 'data')),
  text_size    text not null default 'normal' check (text_size in ('normal', 'large', 'larger')),
  reduce_motion boolean not null default false,
  muted_kinds  text[] not null default '{}',      -- alert kinds this person does not want to see
  updated_at   timestamptz not null default now()
);

create table if not exists saire.workspace_settings (
  id             boolean primary key default true check (id),   -- exactly one row
  ai_enabled     boolean not null default true,
  strict_publish boolean not null default false,
  updated_by     uuid references auth.users (id),
  updated_at     timestamptz not null default now()
);
insert into saire.workspace_settings (id) values (true) on conflict (id) do nothing;

drop trigger if exists user_settings_set_updated_at on saire.user_settings;
create trigger user_settings_set_updated_at before update on saire.user_settings for each row execute function saire.set_updated_at();
drop trigger if exists workspace_settings_set_updated_at on saire.workspace_settings;
create trigger workspace_settings_set_updated_at before update on saire.workspace_settings for each row execute function saire.set_updated_at();

revoke all on saire.user_settings, saire.workspace_settings from public, anon, authenticated;
grant select, insert, update on saire.user_settings to authenticated;
grant select on saire.workspace_settings to authenticated;
grant update (ai_enabled, strict_publish, updated_by) on saire.workspace_settings to authenticated;
grant all on saire.user_settings, saire.workspace_settings to service_role;

alter table saire.user_settings enable row level security;
alter table saire.workspace_settings enable row level security;

drop policy if exists user_settings_own on saire.user_settings;
create policy user_settings_own on saire.user_settings for all to authenticated
  using (user_id = auth.uid() and saire.is_team()) with check (user_id = auth.uid() and saire.is_team());

drop policy if exists workspace_settings_select on saire.workspace_settings;
create policy workspace_settings_select on saire.workspace_settings for select to authenticated using (saire.is_team());
drop policy if exists workspace_settings_update on saire.workspace_settings;
create policy workspace_settings_update on saire.workspace_settings for update to authenticated using (saire.is_admin()) with check (saire.is_admin());

commit;
