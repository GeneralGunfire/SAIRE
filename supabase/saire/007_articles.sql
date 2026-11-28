-- =====================================================================================
-- SAIRE 007: Article Studio
--
--   articles          the working article (rich document + plain-text copy) and where it is in the workflow
--   article_versions  frozen snapshots (never edited or deleted individually); restoring one makes a new current draft
--   article_comments  threaded editorial comments, optionally quoting the passage they are about
--   article_reviews   review requests and the reviewer's answer (approved / changes requested)
--   article_claims    the factual claims the article makes, what supports each, and whether a person has checked it
--
-- Run after 006. Safe to re-run. Touches only schema saire. Never edit this file once it has been run.
-- Rollback (only if nothing depends on it):
--   drop table saire.article_claims, saire.article_reviews, saire.article_comments, saire.article_versions, saire.articles;
-- =====================================================================================

begin;

create table if not exists saire.articles (
  id               uuid primary key default gen_random_uuid(),
  title            text not null default '' check (char_length(title) <= 300),
  subtitle         text check (char_length(subtitle) <= 500),
  status           text not null default 'idea' check (status in ('idea', 'outline', 'drafting', 'review', 'revision', 'approved', 'published')),
  investigation_id uuid references saire.investigations (id) on delete set null,
  audience         text check (char_length(audience) <= 500),
  summary          text check (char_length(summary) <= 2000),
  content          jsonb,
  body             text not null default '' check (char_length(body) <= 300000),
  tags             text[] not null default '{}',
  word_target      integer check (word_target is null or word_target between 50 and 100000),
  archived         boolean not null default false,
  published_at     timestamptz,
  created_by       uuid not null default auth.uid() references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists articles_status_idx on saire.articles (status) where not archived;
create index if not exists articles_investigation_idx on saire.articles (investigation_id);
create index if not exists articles_updated_idx on saire.articles (updated_at desc);

create table if not exists saire.article_versions (
  id         uuid primary key default gen_random_uuid(),
  article_id uuid not null references saire.articles (id) on delete cascade,
  reason     text not null default 'manual' check (reason in ('manual', 'status', 'before_claude', 'before_restore', 'review')),
  label      text check (char_length(label) <= 200),
  status     text,                                   -- the article's status when this was taken
  title      text not null default '',
  content    jsonb,
  body       text not null default '',
  words      integer not null default 0,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index if not exists article_versions_article_idx on saire.article_versions (article_id, created_at desc);

create table if not exists saire.article_comments (
  id          uuid primary key default gen_random_uuid(),
  article_id  uuid not null references saire.articles (id) on delete cascade,
  parent_id   uuid references saire.article_comments (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 5000),
  quote       text check (char_length(quote) <= 1000),   -- the passage the comment is about, as it was when written
  resolved    boolean not null default false,
  resolved_by uuid references auth.users (id),
  created_by  uuid not null default auth.uid() references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists article_comments_article_idx on saire.article_comments (article_id, created_at);

create table if not exists saire.article_reviews (
  id         uuid primary key default gen_random_uuid(),
  article_id uuid not null references saire.articles (id) on delete cascade,
  version_id uuid references saire.article_versions (id) on delete set null,   -- the exact version that was reviewed
  decision   text not null check (decision in ('requested', 'approved', 'changes_requested')),
  reviewer   uuid references auth.users (id),            -- who was asked (requested) or who answered
  body       text check (char_length(body) <= 5000),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index if not exists article_reviews_article_idx on saire.article_reviews (article_id, created_at desc);

create table if not exists saire.article_claims (
  id         uuid primary key default gen_random_uuid(),
  article_id uuid not null references saire.articles (id) on delete cascade,
  text       text not null check (char_length(text) between 1 and 2000),
  status     text not null default 'unchecked' check (status in ('unchecked', 'supported', 'partly', 'unsupported', 'disputed')),
  note       text check (char_length(note) <= 2000),
  refs       jsonb not null default '[]',               -- [{kind, id, label}] the evidence the researcher relies on
  origin     text not null default 'researcher' check (origin in ('researcher', 'ai_suggested')),
  reviewed   boolean not null default true,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists article_claims_article_idx on saire.article_claims (article_id, created_at);

-- updated_at and "last activity" on the investigation
do $$
declare t text;
begin
  foreach t in array array['articles', 'article_comments', 'article_claims']
  loop
    execute format('drop trigger if exists %I on saire.%I', t || '_set_updated_at', t);
    execute format('create trigger %I before update on saire.%I for each row execute function saire.set_updated_at()', t || '_set_updated_at', t);
  end loop;
end $$;
drop trigger if exists articles_touch on saire.articles;
create trigger articles_touch after insert or update or delete on saire.articles for each row execute function saire.touch_investigation();

-- privileges and Row Level Security
revoke all on saire.articles, saire.article_versions, saire.article_comments, saire.article_reviews, saire.article_claims from public, anon, authenticated;
grant select, insert, update, delete on saire.articles, saire.article_comments, saire.article_claims to authenticated;
grant select, insert, delete on saire.article_reviews to authenticated;
grant select, insert on saire.article_versions to authenticated;   -- versions are never edited

alter table saire.articles         enable row level security;
alter table saire.article_versions enable row level security;
alter table saire.article_comments enable row level security;
alter table saire.article_reviews  enable row level security;
alter table saire.article_claims   enable row level security;

drop policy if exists articles_select on saire.articles;
create policy articles_select on saire.articles for select to authenticated using (saire.is_team());
drop policy if exists articles_insert on saire.articles;
create policy articles_insert on saire.articles for insert to authenticated with check (saire.is_team() and created_by = auth.uid());
drop policy if exists articles_update on saire.articles;
create policy articles_update on saire.articles for update to authenticated using (saire.is_team()) with check (saire.is_team());
drop policy if exists articles_delete on saire.articles;
create policy articles_delete on saire.articles for delete to authenticated using (saire.is_team() and created_by = auth.uid());

drop policy if exists article_versions_select on saire.article_versions;
create policy article_versions_select on saire.article_versions for select to authenticated using (saire.is_team());
drop policy if exists article_versions_insert on saire.article_versions;
create policy article_versions_insert on saire.article_versions for insert to authenticated with check (saire.is_team() and created_by = auth.uid());

drop policy if exists article_comments_select on saire.article_comments;
create policy article_comments_select on saire.article_comments for select to authenticated using (saire.is_team());
drop policy if exists article_comments_insert on saire.article_comments;
create policy article_comments_insert on saire.article_comments for insert to authenticated with check (saire.is_team() and created_by = auth.uid());
drop policy if exists article_comments_update on saire.article_comments;
create policy article_comments_update on saire.article_comments for update to authenticated using (saire.is_team()) with check (saire.is_team());
drop policy if exists article_comments_delete on saire.article_comments;
create policy article_comments_delete on saire.article_comments for delete to authenticated using (saire.is_team() and created_by = auth.uid());

drop policy if exists article_reviews_select on saire.article_reviews;
create policy article_reviews_select on saire.article_reviews for select to authenticated using (saire.is_team());
drop policy if exists article_reviews_insert on saire.article_reviews;
create policy article_reviews_insert on saire.article_reviews for insert to authenticated with check (saire.is_team() and created_by = auth.uid());
drop policy if exists article_reviews_delete on saire.article_reviews;
create policy article_reviews_delete on saire.article_reviews for delete to authenticated using (saire.is_team() and created_by = auth.uid());

drop policy if exists article_claims_select on saire.article_claims;
create policy article_claims_select on saire.article_claims for select to authenticated using (saire.is_team());
drop policy if exists article_claims_insert on saire.article_claims;
create policy article_claims_insert on saire.article_claims for insert to authenticated with check (saire.is_team() and created_by = auth.uid());
drop policy if exists article_claims_update on saire.article_claims;
create policy article_claims_update on saire.article_claims for update to authenticated using (saire.is_team()) with check (saire.is_team());
drop policy if exists article_claims_delete on saire.article_claims;
create policy article_claims_delete on saire.article_claims for delete to authenticated using (saire.is_team());

commit;
