-- =====================================================================================
-- SAIRE readers and publication  (011)
--
-- STATUS: PROPOSED. NOT EXECUTED. Run it yourself in the SQL editor after 001-010. Never edit it once run.
--
-- WHAT THIS ADDS (all in schema `saire`, plus one SAIRE-only storage bucket):
--
--   Publication (what the public may read)
--     publications            a deliberate PUBLIC COPY of an article, written only by publish_article(). The
--                             team's article, notes, claims, comments, reviews and sources are never exposed.
--     topics                  editor-managed subjects (a flexible list, not a fixed category scheme)
--     public_investigations   editor-written public pages for an ongoing body of work
--     reader_feedback         corrections, factual concerns, questions and suggestions from readers
--     functions               publish_article(), unpublish_publication(), and the read-only reader_* functions
--     bucket saire-published  PUBLIC bucket holding copies of the pictures used in published stories
--
--   Reader accounts (own-row only)
--     reader_settings, reader_saves, reader_lists, reader_follows, reader_history
--
-- HOW PUBLIC ACCESS WORKS (and why it is safe)
--   * `anon` gets USAGE on schema saire and EXECUTE on the reader_* functions below. It gets NO table privileges.
--   * Each reader_* function is SECURITY DEFINER, read-only, returns only state = 'published' rows and only the
--     columns a reader may see. Nothing else in `saire` is reachable without signing in as a team member.
--   * Publishing is an explicit editor action (publish_article). A draft, an approval or a Claude suggestion never
--     makes anything public. Unpublishing, archiving or deleting the article takes the public copy down at once.
--
-- ISOLATION FROM MARGIN
--   Nothing outside `saire` is read or changed, apart from ONE new storage bucket and policies that only match that
--   bucket id. There are no triggers on auth.users and no change to any Margin function, policy or table.
--
-- READER SIGN-UP (read this)
--   Reader accounts live in the shared sign-in table (auth.users). Margin has a trigger on that table that refuses
--   new accounts once it has two users and creates Margin rows for every new account. Public sign-up from SAIRE would
--   hit that trigger, so reader registration is OFF by default (workspace_settings.reader_accounts = false), and the
--   reader site works fully without an account (saves, follows and history are kept on the device). An administrator
--   can switch registration on in Settings only after the sign-up path is safe (see docs/readers.md).
--
-- ROLLBACK (SAIRE objects only):
--   drop table saire.reader_history, saire.reader_follows, saire.reader_saves, saire.reader_lists, saire.reader_settings,
--              saire.reader_feedback, saire.publications, saire.public_investigations, saire.topics;
--   alter table saire.workspace_settings drop column reader_accounts;
--   drop policy saire_published_select on storage.objects; (and the insert/update/delete policies of the same name prefix)
--   delete from storage.buckets where id = 'saire-published';   -- only when the bucket is empty
-- =====================================================================================

begin;

grant usage on schema saire to anon;

alter table saire.workspace_settings add column if not exists reader_accounts boolean not null default false;
grant update (reader_accounts) on saire.workspace_settings to authenticated;   -- the existing policy limits updates to administrators

-- Any signed-in SAIRE account (reader, or active team member).
create or replace function saire.has_account()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select account_type <> 'team' or active from saire.profiles where id = auth.uid()), false) $$;
revoke all on function saire.has_account() from public, anon;
grant execute on function saire.has_account() to authenticated;

-- ---------------------------------------------------------------------------------
-- Topics
-- ---------------------------------------------------------------------------------
create table if not exists saire.topics (
  slug       text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{0,60}$'),
  name       text not null check (char_length(name) between 1 and 80),
  summary    text check (char_length(summary) <= 300),
  intro      text check (char_length(intro) <= 6000),
  image      text check (char_length(image) <= 200),      -- a picture shipped with the site, e.g. /assets/saire/...
  position   integer not null default 0,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists topics_set_updated_at on saire.topics;
create trigger topics_set_updated_at before update on saire.topics for each row execute function saire.set_updated_at();

insert into saire.topics (slug, name, summary, image, position) values
  ('governance-institutions', 'Governance & Institutions', 'How public bodies are structured, resourced and held to account.', '/assets/saire/institutions-civic.webp', 1),
  ('society-communities', 'Society & Communities', 'The conditions of everyday life: how people move, work, live and are served.', '/assets/saire/society-transport.webp', 2),
  ('economy-development', 'Economy & Development', 'Small business, informal trade, local economies and the policies that shape them.', '/assets/saire/economy-small-business.webp', 3),
  ('infrastructure-public-services', 'Infrastructure & Public Services', 'Energy, water, transport and the networks that quietly hold everything else up.', '/assets/saire/infrastructure-energy.webp', 4),
  ('policy-regulation', 'Policy & Regulation', 'The rules, mandates and oversight that govern how services are planned and delivered.', '/assets/saire/public-services-water.webp', 5),
  ('systems-structural-issues', 'Systems & Structural Issues', 'The underlying causes that connect problems which look separate on the surface.', '/assets/saire/systems-street.webp', 6)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------------
-- Public investigations: a body of work readers can follow
-- ---------------------------------------------------------------------------------
create table if not exists saire.public_investigations (
  slug         text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{0,60}$'),
  title        text not null check (char_length(title) between 1 and 200),
  summary      text check (char_length(summary) <= 600),
  background   text check (char_length(background) <= 12000),
  status       text not null default 'ongoing' check (status in ('ongoing', 'paused', 'concluded')),
  image        text check (char_length(image) <= 200),
  topics       text[] not null default '{}' check (cardinality(topics) <= 10),
  timeline     jsonb not null default '[]'::jsonb,          -- [{ "date": "2025-03-01", "title": "...", "note": "..." }]
  published    boolean not null default false,
  published_at timestamptz,
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
drop trigger if exists public_investigations_set_updated_at on saire.public_investigations;
create trigger public_investigations_set_updated_at before update on saire.public_investigations for each row execute function saire.set_updated_at();

-- ---------------------------------------------------------------------------------
-- Publications: the public copy
-- ---------------------------------------------------------------------------------
create table if not exists saire.publications (
  id                uuid primary key default gen_random_uuid(),
  article_id        uuid unique references saire.articles (id) on delete set null,
  slug              text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,100}$'),
  state             text not null default 'published' check (state in ('published', 'retracted', 'unpublished')),
  content_type      text not null default 'article' check (content_type in ('investigation', 'article', 'explainer', 'report', 'analysis', 'briefing', 'update', 'editorial', 'special')),
  format            text not null default 'document' check (format in ('document', 'story')),
  title             text not null check (char_length(title) between 1 and 300),
  subtitle          text,
  summary           text,
  byline            text not null default 'SAIRE Research' check (char_length(byline) <= 200),
  content           jsonb,
  pages             jsonb,
  design            jsonb,
  body              text not null default '',
  words             integer not null default 0,
  tags              text[] not null default '{}',
  topics            text[] not null default '{}',
  investigation_slug text references saire.public_investigations (slug) on update cascade on delete set null,
  cover             jsonb,                                  -- { kind: 'asset' | 'stock', ref: '...' }
  featured          boolean not null default false,
  assets            jsonb not null default '[]'::jsonb,     -- the pictures the story uses: [{ path, width, height }]
  analyses          jsonb not null default '[]'::jsonb,     -- frozen results behind charts: [{ id, title, config, snapshot }]
  refs              jsonb not null default '[]'::jsonb,     -- the public reference list the editor chose
  updates           jsonb not null default '[]'::jsonb,     -- corrections and updates: [{ at, note }]
  retraction_note   text,
  published_at      timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  published_by      uuid default auth.uid() references auth.users (id) on delete set null,
  search            tsvector generated always as (
                      setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
                      setweight(to_tsvector('english', coalesce(subtitle, '') || ' ' || coalesce(summary, '')), 'B') ||
                      setweight(to_tsvector('english', coalesce(body, '')), 'C')) stored
);
create index if not exists publications_state_idx on saire.publications (state, published_at desc);
create index if not exists publications_search_idx on saire.publications using gin (search);
create index if not exists publications_topics_idx on saire.publications using gin (topics);

-- Taking an article down (archive or delete) takes the public copy down with it.
create or replace function saire.unpublish_with_article()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update saire.publications set state = 'unpublished', updated_at = now() where article_id = old.id and state <> 'unpublished';
    return old;
  end if;
  if new.archived and not old.archived then
    update saire.publications set state = 'unpublished', updated_at = now() where article_id = new.id and state <> 'unpublished';
  end if;
  return new;
end $$;
drop trigger if exists articles_unpublish_on_delete on saire.articles;
create trigger articles_unpublish_on_delete before delete on saire.articles for each row execute function saire.unpublish_with_article();
drop trigger if exists articles_unpublish_on_archive on saire.articles;
create trigger articles_unpublish_on_archive after update of archived on saire.articles for each row execute function saire.unpublish_with_article();

-- ---------------------------------------------------------------------------------
-- Reader feedback
-- ---------------------------------------------------------------------------------
create table if not exists saire.reader_feedback (
  id             uuid primary key default gen_random_uuid(),
  publication_id uuid references saire.publications (id) on delete set null,
  kind           text not null check (kind in ('correction', 'factual_concern', 'question', 'suggestion', 'topic_request', 'other')),
  message        text not null check (char_length(message) between 10 and 2000),
  contact        text check (char_length(contact) <= 200),   -- optional, only if the reader chose to give it
  user_id        uuid references auth.users (id) on delete set null,
  status         text not null default 'new' check (status in ('new', 'seen', 'resolved', 'dismissed')),
  team_note      text check (char_length(team_note) <= 2000),
  handled_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  handled_at     timestamptz
);
create index if not exists reader_feedback_status_idx on saire.reader_feedback (status, created_at desc);

-- ---------------------------------------------------------------------------------
-- Reader-owned data
-- ---------------------------------------------------------------------------------
create table if not exists saire.reader_settings (
  user_id          uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  prefs            jsonb not null default '{}'::jsonb,
  personalise      boolean not null default true,       -- use follows, saves and history to suggest reading
  keep_history     boolean not null default true,
  updates_seen_at  timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create table if not exists saire.reader_lists (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
create table if not exists saire.reader_saves (
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  publication_id uuid not null references saire.publications (id) on delete cascade,
  list_id        uuid references saire.reader_lists (id) on delete set null,
  created_at     timestamptz not null default now(),
  primary key (user_id, publication_id)
);
create table if not exists saire.reader_follows (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('topic', 'investigation')),
  slug       text not null check (char_length(slug) <= 100),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, slug)
);
create table if not exists saire.reader_history (
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  publication_id uuid not null references saire.publications (id) on delete cascade,
  progress       real not null default 0 check (progress between 0 and 1),
  first_read_at  timestamptz not null default now(),
  last_read_at   timestamptz not null default now(),
  primary key (user_id, publication_id)
);
create index if not exists reader_history_recent_idx on saire.reader_history (user_id, last_read_at desc);
create index if not exists reader_lists_user_idx on saire.reader_lists (user_id);

-- Privileges: tables are for signed-in people only. `anon` has none.
revoke all on saire.topics, saire.public_investigations, saire.publications, saire.reader_feedback,
              saire.reader_settings, saire.reader_lists, saire.reader_saves, saire.reader_follows, saire.reader_history
  from public, anon, authenticated;
grant select on saire.topics, saire.public_investigations, saire.publications, saire.reader_feedback to authenticated;   -- narrowed to the team by policy
grant insert, update, delete on saire.topics, saire.public_investigations to authenticated;                              -- editors, by policy
grant update (featured, topics, content_type, investigation_slug, byline, cover) on saire.publications to authenticated;
grant update (status, team_note, handled_by, handled_at) on saire.reader_feedback to authenticated;
grant select, insert, update, delete on saire.reader_settings, saire.reader_lists, saire.reader_saves, saire.reader_follows, saire.reader_history to authenticated;
grant all on saire.topics, saire.public_investigations, saire.publications, saire.reader_feedback,
             saire.reader_settings, saire.reader_lists, saire.reader_saves, saire.reader_follows, saire.reader_history to service_role;

alter table saire.topics enable row level security;
alter table saire.public_investigations enable row level security;
alter table saire.publications enable row level security;
alter table saire.reader_feedback enable row level security;
alter table saire.reader_settings enable row level security;
alter table saire.reader_lists enable row level security;
alter table saire.reader_saves enable row level security;
alter table saire.reader_follows enable row level security;
alter table saire.reader_history enable row level security;

-- Team tools. Everyone on the team can read; editors write.
drop policy if exists topics_team_select on saire.topics;
create policy topics_team_select on saire.topics for select to authenticated using (saire.is_team());
drop policy if exists topics_editor_write on saire.topics;
create policy topics_editor_write on saire.topics for all to authenticated using (saire.is_editor()) with check (saire.is_editor());

drop policy if exists pubinv_team_select on saire.public_investigations;
create policy pubinv_team_select on saire.public_investigations for select to authenticated using (saire.is_team());
drop policy if exists pubinv_editor_write on saire.public_investigations;
create policy pubinv_editor_write on saire.public_investigations for all to authenticated using (saire.is_editor()) with check (saire.is_editor());

drop policy if exists publications_team_select on saire.publications;
create policy publications_team_select on saire.publications for select to authenticated using (saire.is_team());
drop policy if exists publications_editor_update on saire.publications;
create policy publications_editor_update on saire.publications for update to authenticated using (saire.is_editor()) with check (saire.is_editor());

drop policy if exists feedback_team_select on saire.reader_feedback;
create policy feedback_team_select on saire.reader_feedback for select to authenticated using (saire.can_write());
drop policy if exists feedback_team_update on saire.reader_feedback;
create policy feedback_team_update on saire.reader_feedback for update to authenticated using (saire.can_write()) with check (saire.can_write());

-- Reader data: only my own rows, and only with a SAIRE account.
do $$
declare t text;
begin
  foreach t in array array['reader_settings', 'reader_lists', 'reader_saves', 'reader_follows', 'reader_history'] loop
    execute format('drop policy if exists %I on saire.%I', t || '_own', t);
    execute format('create policy %I on saire.%I for all to authenticated using (user_id = auth.uid() and saire.has_account()) with check (user_id = auth.uid() and saire.has_account())', t || '_own', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------
-- Publishing (editors only)
-- ---------------------------------------------------------------------------------
create or replace function saire.publish_article(p_article uuid, p_meta jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  a saire.articles%rowtype;
  pub saire.publications%rowtype;
  v_slug text; v_assets jsonb; v_analyses jsonb; v_refs jsonb; v_cover jsonb; v_topics text[]; v_ids text[];
  v_type text; v_byline text; v_inv text; v_note text; v_words integer; v_pages jsonb;
begin
  if not saire.is_editor() then raise exception 'Only an editor can publish.'; end if;
  select * into a from saire.articles where id = p_article for update;
  if not found then raise exception 'That article could not be found.'; end if;
  if a.status <> 'approved' then raise exception 'Only an approved article can be published.'; end if;
  if a.archived then raise exception 'An archived article cannot be published.'; end if;
  if char_length(btrim(coalesce(a.title, ''))) = 0 then raise exception 'The article has no title.'; end if;
  if char_length(btrim(coalesce(a.body, ''))) = 0 then raise exception 'The article has no text.'; end if;

  p_meta := coalesce(p_meta, '{}'::jsonb);
  v_type := coalesce(nullif(p_meta ->> 'content_type', ''), 'article');
  v_byline := left(coalesce(nullif(btrim(p_meta ->> 'byline'), ''), 'SAIRE Research'), 200);
  v_note := nullif(left(btrim(coalesce(p_meta ->> 'update_note', '')), 500), '');
  v_pages := case when a.format = 'story' then coalesce(a.pages, '[]'::jsonb) else null end;

  v_topics := coalesce(array(select t from (select jsonb_array_elements_text(case when jsonb_typeof(p_meta -> 'topics') = 'array' then p_meta -> 'topics' else '[]'::jsonb end) as t) x
                             where exists (select 1 from saire.topics where slug = x.t) limit 10), '{}');
  v_inv := nullif(p_meta ->> 'investigation_slug', '');
  if v_inv is not null and not exists (select 1 from saire.public_investigations where slug = v_inv) then v_inv := null; end if;

  -- the pictures this story really uses (and the cover, if it is an upload)
  v_cover := p_meta -> 'cover';
  if v_cover is not null and not (jsonb_typeof(v_cover) = 'object' and (
       (v_cover ->> 'kind' = 'stock' and coalesce(v_cover ->> 'ref', '') like '/%')
    or (v_cover ->> 'kind' = 'asset' and exists (select 1 from saire.article_assets s where s.article_id = a.id and s.path = v_cover ->> 'ref')))) then
    v_cover := null;
  end if;
  v_assets := coalesce((select jsonb_agg(jsonb_build_object('path', s.path, 'width', s.width, 'height', s.height))
                        from saire.article_assets s
                        where s.article_id = a.id and (position(s.path in coalesce(a.pages::text, '')) > 0 or coalesce(v_cover ->> 'ref', '') = s.path)), '[]'::jsonb);

  -- the saved results behind any charts, frozen so readers never need the data tables
  v_ids := coalesce(array(select distinct el ->> 'analysisId'
                          from jsonb_array_elements(coalesce(v_pages, '[]'::jsonb)) pg, jsonb_array_elements(coalesce(pg -> 'els', '[]'::jsonb)) el
                          where el ->> 'type' = 'chart' and coalesce(el ->> 'analysisId', '') <> ''), '{}');
  v_analyses := coalesce((select jsonb_agg(jsonb_build_object('id', an.id, 'title', an.title, 'config', an.config, 'snapshot', an.snapshot)) from saire.analyses an where an.id::text = any (v_ids)), '[]'::jsonb);

  -- the public reference list: only what the editor chose, and only these fields
  v_refs := coalesce((select jsonb_agg(jsonb_build_object('id', r ->> 'id', 'title', left(r ->> 'title', 300), 'publisher', left(r ->> 'publisher', 200),
                        'url', case when (r ->> 'url') ~* '^https?://' then left(r ->> 'url', 1000) end, 'date', left(r ->> 'date', 40)))
                      from jsonb_array_elements(case when jsonb_typeof(p_meta -> 'references') = 'array' then p_meta -> 'references' else '[]'::jsonb end) r
                      where coalesce(r ->> 'id', '') <> ''), '[]'::jsonb);

  v_words := coalesce(array_length(regexp_split_to_array(btrim(a.body), '\s+'), 1), 0);
  select * into pub from saire.publications where article_id = a.id;

  if found then
    update saire.publications set
      state = 'published', retraction_note = null, content_type = v_type, format = a.format, title = a.title, subtitle = a.subtitle, summary = a.summary,
      byline = v_byline, content = case when a.format = 'document' then a.content end, pages = v_pages, design = case when a.format = 'story' then a.design end,
      body = a.body, words = v_words, tags = a.tags, topics = v_topics, investigation_slug = v_inv, cover = v_cover,
      featured = coalesce((p_meta ->> 'featured')::boolean, false), assets = v_assets, analyses = v_analyses, refs = v_refs,
      updates = case when v_note is null then updates else updates || jsonb_build_array(jsonb_build_object('at', now(), 'note', v_note)) end,
      updated_at = now(), published_by = auth.uid()
    where id = pub.id returning * into pub;
  else
    v_slug := trim(both '-' from regexp_replace(lower(coalesce(nullif(a.title, ''), 'article')), '[^a-z0-9]+', '-', 'g'));
    v_slug := left(coalesce(nullif(v_slug, ''), 'article'), 60) || '-' || left(replace(a.id::text, '-', ''), 6);
    insert into saire.publications (article_id, slug, content_type, format, title, subtitle, summary, byline, content, pages, design, body, words, tags, topics,
                                    investigation_slug, cover, featured, assets, analyses, refs)
    values (a.id, v_slug, v_type, a.format, a.title, a.subtitle, a.summary, v_byline, case when a.format = 'document' then a.content end, v_pages,
            case when a.format = 'story' then a.design end, a.body, v_words, a.tags, v_topics, v_inv, v_cover, coalesce((p_meta ->> 'featured')::boolean, false), v_assets, v_analyses, v_refs)
    returning * into pub;
  end if;

  update saire.articles set status = 'published', published_at = coalesce(published_at, now()) where id = a.id;
  return jsonb_build_object('id', pub.id, 'slug', pub.slug);
end $$;

-- Takes a publication down. 'unpublish' removes it (the address then shows "not found");
-- 'retract' keeps a public notice at the address saying it was withdrawn and why.
create or replace function saire.unpublish_publication(p_id uuid, p_mode text default 'unpublish', p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare pub saire.publications%rowtype;
begin
  if not saire.is_editor() then raise exception 'Only an editor can unpublish.'; end if;
  if p_mode not in ('unpublish', 'retract') then raise exception 'Unknown mode.'; end if;
  if p_mode = 'retract' and char_length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Say why it is being withdrawn.'; end if;
  select * into pub from saire.publications where id = p_id for update;
  if not found then raise exception 'That publication could not be found.'; end if;
  update saire.publications set state = case when p_mode = 'retract' then 'retracted' else 'unpublished' end,
         retraction_note = case when p_mode = 'retract' then left(btrim(p_note), 1000) else null end, featured = false, updated_at = now()
   where id = p_id;
  if pub.article_id is not null then update saire.articles set status = 'revision' where id = pub.article_id and status = 'published'; end if;
end $$;

-- ---------------------------------------------------------------------------------
-- Reading (open to everyone, read-only, published material only)
-- ---------------------------------------------------------------------------------
create or replace function saire.reader_config()
returns jsonb language sql stable security definer set search_path = ''
as $$ select jsonb_build_object('accounts', coalesce((select reader_accounts from saire.workspace_settings where id), false)) $$;

create or replace function saire.reader_catalogue()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'slug', p.slug, 'title', p.title, 'subtitle', p.subtitle, 'summary', p.summary, 'type', p.content_type, 'format', p.format,
    'byline', p.byline, 'topics', p.topics, 'tags', p.tags, 'investigation', p.investigation_slug, 'cover', p.cover, 'featured', p.featured,
    'words', p.words, 'published_at', p.published_at, 'updated_at', p.updated_at,
    'size', case when p.format = 'story' then p.design ->> 'size' end, 'updated', jsonb_array_length(p.updates) > 0
  ) order by p.published_at desc), '[]'::jsonb)
  from saire.publications p where p.state = 'published'
$$;

create or replace function saire.reader_publication(p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case
    when p.state = 'published' then jsonb_build_object(
      'state', 'published', 'id', p.id, 'slug', p.slug, 'title', p.title, 'subtitle', p.subtitle, 'summary', p.summary, 'type', p.content_type, 'format', p.format,
      'byline', p.byline, 'topics', p.topics, 'tags', p.tags, 'investigation', p.investigation_slug, 'cover', p.cover, 'words', p.words,
      'content', p.content, 'pages', p.pages, 'design', p.design, 'assets', p.assets, 'analyses', p.analyses, 'refs', p.refs, 'updates', p.updates,
      'published_at', p.published_at, 'updated_at', p.updated_at)
    when p.state = 'retracted' then jsonb_build_object('state', 'retracted', 'slug', p.slug, 'title', p.title, 'note', p.retraction_note, 'published_at', p.published_at, 'updated_at', p.updated_at)
  end
  from saire.publications p where p.slug = left(coalesce(p_slug, ''), 120)
$$;

create or replace function saire.reader_topics()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', t.slug, 'name', t.name, 'summary', t.summary, 'intro', t.intro, 'image', t.image, 'count',
           (select count(*) from saire.publications p where p.state = 'published' and t.slug = any (p.topics))) order by t.position, t.name), '[]'::jsonb)
  from saire.topics t
$$;

create or replace function saire.reader_investigations()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', i.slug, 'title', i.title, 'summary', i.summary, 'status', i.status, 'image', i.image, 'topics', i.topics,
           'published_at', i.published_at, 'updated_at', i.updated_at,
           'count', (select count(*) from saire.publications p where p.state = 'published' and p.investigation_slug = i.slug),
           'latest', (select max(p.updated_at) from saire.publications p where p.state = 'published' and p.investigation_slug = i.slug)) order by i.updated_at desc), '[]'::jsonb)
  from saire.public_investigations i where i.published
$$;

create or replace function saire.reader_investigation(p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('slug', i.slug, 'title', i.title, 'summary', i.summary, 'background', i.background, 'status', i.status, 'image', i.image,
           'topics', i.topics, 'timeline', i.timeline, 'published_at', i.published_at, 'updated_at', i.updated_at)
  from saire.public_investigations i where i.published and i.slug = left(coalesce(p_slug, ''), 100)
$$;

-- Word search over the published text. Snippets mark matches with << and >> (the page turns these into highlights).
create or replace function saire.reader_search(p_q text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare q tsquery; term text; out jsonb;
begin
  p_q := left(btrim(coalesce(p_q, '')), 100);
  if char_length(p_q) < 2 then return '[]'::jsonb; end if;
  q := websearch_to_tsquery('english', p_q);
  term := '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  select coalesce(jsonb_agg(jsonb_build_object('slug', x.slug, 'rank', x.rank, 'snippet', x.snip) order by x.rank desc), '[]'::jsonb) into out from (
    select p.slug,
           ts_rank_cd(p.search, q) + case when p.title ilike term then 1 else 0 end + case when p.summary ilike term then 0.3 else 0 end as rank,
           ts_headline('english', p.body, q, 'MaxFragments=1,MaxWords=30,MinWords=12,StartSel=<<,StopSel=>>') as snip
    from saire.publications p
    where p.state = 'published' and (p.search @@ q or p.title ilike term or p.summary ilike term)
    order by 2 desc limit 60) x;
  return out;
end $$;

-- A reader's message to the research team. Open to everyone, so it is validated and rate-limited.
create or replace function saire.reader_submit_feedback(p_slug text, p_kind text, p_message text, p_contact text default null, p_hp text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_pub uuid; v_msg text; v_contact text; v_kind_label text; r record;
begin
  if coalesce(p_hp, '') <> '' then return; end if;                     -- a hidden field only automated senders fill in
  v_msg := btrim(coalesce(p_message, ''));
  if char_length(v_msg) < 10 then raise exception 'Please write at least a sentence.'; end if;
  if char_length(v_msg) > 2000 then raise exception 'That message is too long (2000 characters at most).'; end if;
  if p_kind not in ('correction', 'factual_concern', 'question', 'suggestion', 'topic_request', 'other') then raise exception 'Choose what the message is about.'; end if;
  if (select count(*) from saire.reader_feedback where created_at > now() - interval '10 minutes') >= 40 then raise exception 'We are receiving a lot of messages just now. Please try again later.'; end if;
  if auth.uid() is not null and (select count(*) from saire.reader_feedback where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 5 then raise exception 'You have sent several messages. Please wait a little before sending another.'; end if;
  v_contact := nullif(left(btrim(coalesce(p_contact, '')), 200), '');
  if v_contact is not null and v_contact !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'That email address does not look right.'; end if;
  select id into v_pub from saire.publications where slug = left(coalesce(p_slug, ''), 120) and state in ('published', 'retracted');
  insert into saire.reader_feedback (publication_id, kind, message, contact, user_id) values (v_pub, p_kind, v_msg, v_contact, auth.uid());
  v_kind_label := case p_kind when 'correction' then 'Correction' when 'factual_concern' then 'Factual concern' when 'question' then 'Question' when 'suggestion' then 'Suggestion' when 'topic_request' then 'Topic request' else 'Message' end;
  for r in select id from saire.profiles where account_type = 'team' and active and team_role in ('admin', 'editor') loop
    insert into saire.notifications (user_id, actor_id, kind, title, body, link, entity_kind, entity_id)
    values (r.id, r.id, 'reader_feedback', 'Reader feedback: ' || v_kind_label, left(v_msg, 200), '/team/publishing?tab=feedback', 'publication', v_pub);
  end loop;
end $$;

revoke all on function saire.publish_article(uuid, jsonb), saire.unpublish_publication(uuid, text, text), saire.unpublish_with_article() from public, anon;
grant execute on function saire.publish_article(uuid, jsonb), saire.unpublish_publication(uuid, text, text) to authenticated;
revoke all on function saire.reader_config(), saire.reader_catalogue(), saire.reader_publication(text), saire.reader_topics(), saire.reader_investigations(),
                       saire.reader_investigation(text), saire.reader_search(text), saire.reader_submit_feedback(text, text, text, text, text) from public;
grant execute on function saire.reader_config(), saire.reader_catalogue(), saire.reader_publication(text), saire.reader_topics(), saire.reader_investigations(),
                          saire.reader_investigation(text), saire.reader_search(text), saire.reader_submit_feedback(text, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------------
-- Storage: ONE public bucket for the pictures of published stories. Editors write; the policies only match this bucket.
-- ---------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('saire-published', 'saire-published', true, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists saire_published_select on storage.objects;
create policy saire_published_select on storage.objects for select to authenticated using (bucket_id = 'saire-published' and saire.is_editor());
drop policy if exists saire_published_insert on storage.objects;
create policy saire_published_insert on storage.objects for insert to authenticated with check (bucket_id = 'saire-published' and saire.is_editor());
drop policy if exists saire_published_update on storage.objects;
create policy saire_published_update on storage.objects for update to authenticated using (bucket_id = 'saire-published' and saire.is_editor()) with check (bucket_id = 'saire-published' and saire.is_editor());
drop policy if exists saire_published_delete on storage.objects;
create policy saire_published_delete on storage.objects for delete to authenticated using (bucket_id = 'saire-published' and saire.is_editor());

commit;
