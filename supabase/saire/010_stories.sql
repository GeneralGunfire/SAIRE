-- =====================================================================================
-- SAIRE 010: Story format for Article Studio (pages, images, page numbers)
--
--   articles.format   'document' (the existing rich-text article) or 'story' (designed pages)
--   articles.pages    the pages of a story: backgrounds and the text, image, shape and chart elements on each
--   articles.design   page size, theme, page numbers, running header and footer
--   article_versions  gain pages and design, so a saved version restores the layout as well as the words
--   article_assets    the pictures uploaded into a story (the files live in the private saire-repository bucket
--                     under articles/<article id>/)
--
-- Run after 007 and 008 (it uses saire.can_write()). Safe to re-run. Touches only schema saire.
-- Never edit this file once it has been run.
-- Rollback (only if nothing depends on it):
--   drop table saire.article_assets;
--   alter table saire.article_versions drop column pages, drop column design;
--   alter table saire.articles drop column format, drop column pages, drop column design;
-- =====================================================================================

begin;

alter table saire.articles
  add column if not exists format text not null default 'document' check (format in ('document', 'story')),
  add column if not exists pages  jsonb,
  add column if not exists design jsonb;

alter table saire.article_versions
  add column if not exists pages  jsonb,
  add column if not exists design jsonb;

create table if not exists saire.article_assets (
  id         uuid primary key default gen_random_uuid(),
  article_id uuid not null references saire.articles (id) on delete cascade,
  path       text not null check (char_length(path) <= 500),         -- object path inside the saire-repository bucket
  name       text check (char_length(name) <= 200),
  mime       text check (char_length(mime) <= 100),
  size       integer check (size is null or size >= 0),
  width      integer,
  height     integer,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index if not exists article_assets_article_idx on saire.article_assets (article_id, created_at desc);

revoke all on saire.article_assets from public, anon, authenticated;
grant select, insert, delete on saire.article_assets to authenticated;
grant all on saire.article_assets to service_role;
alter table saire.article_assets enable row level security;

drop policy if exists article_assets_select on saire.article_assets;
create policy article_assets_select on saire.article_assets for select to authenticated using (saire.is_team());
drop policy if exists article_assets_insert on saire.article_assets;
create policy article_assets_insert on saire.article_assets for insert to authenticated with check (saire.is_team() and created_by = auth.uid());
drop policy if exists article_assets_delete on saire.article_assets;
create policy article_assets_delete on saire.article_assets for delete to authenticated using (saire.is_team() and created_by = auth.uid());

-- a viewer can read but not write (same guards as every other SAIRE table, see 008)
drop policy if exists article_assets_guard_ins on saire.article_assets;
create policy article_assets_guard_ins on saire.article_assets as restrictive for insert to authenticated with check (saire.can_write());
drop policy if exists article_assets_guard_del on saire.article_assets;
create policy article_assets_guard_del on saire.article_assets as restrictive for delete to authenticated using (saire.can_write());

commit;
