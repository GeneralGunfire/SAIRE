-- =====================================================================================
-- SAIRE research system  (004): Investigations workspace + Research Repository
--
-- STATUS: PROPOSED. NOT EXECUTED. Review, then run by hand in the Supabase SQL editor, after 001, 002 and 003.
--
-- Shared Supabase project: Margin (a separate app) also lives here. Everything below is in schema `saire`,
-- plus ONE private storage bucket and its policies, all scoped to that bucket id. Nothing in `public`, `auth`,
-- Margin's buckets, or any Margin object is created, altered or dropped. No triggers on `auth.users`.
--
-- ACCESS MODEL (unchanged from 002): SAIRE is a small team, so every TEAM account can read and work on all
-- investigations and all repository material. Every policy requires saire.is_team() first, so a Reader or a
-- Margin-only user sees nothing. Membership (lead/member) still decides who can delete an investigation or
-- manage its members. Rows record who created them and cannot be created in someone else's name.
--
-- WHAT THIS CHANGES ON AN EXISTING TABLE
--   saire.investigations.status  enum -> text with a CHECK, because the lifecycle changes:
--       proposed, active, researching, analysis, writing, review, completed, archived
--     existing rows are mapped: draft -> proposed, paused -> active, complete -> completed (archived is kept).
--     The old enum type saire.investigation_status is left in place, unused.
--   saire.investigations gains: research_question, background, scope, location, category, priority, tags, target_date.
--
-- OBJECTS CREATED (schema saire)
--   tables   research_questions, sources, investigation_sources, question_sources, findings, finding_sources,
--            investigation_notes, investigation_documents, document_sources, document_findings,
--            source_relations, ai_conversations, ai_messages, activity
--   functions team_directory(), rename_tag(), search_text_for(), sources_search_update(), touch_investigation()
--   storage  bucket `saire-repository` (private) + 4 policies that only match that bucket
-- =====================================================================================

begin;

-- ---------------------------------------------------------------------------------
-- 1. Investigations: lifecycle and working-environment fields
-- ---------------------------------------------------------------------------------
alter table saire.investigations alter column status drop default;
alter table saire.investigations alter column status type text using status::text;

update saire.investigations
set status = case status when 'draft' then 'proposed' when 'paused' then 'active' when 'complete' then 'completed' else status end
where status in ('draft', 'paused', 'complete');

do $$ begin
  alter table saire.investigations add constraint investigations_status_check
    check (status in ('proposed', 'active', 'researching', 'analysis', 'writing', 'review', 'completed', 'archived'));
exception when duplicate_object then null; end $$;
alter table saire.investigations alter column status set default 'proposed';

alter table saire.investigations add column if not exists research_question text check (char_length(research_question) <= 2000);
alter table saire.investigations add column if not exists background        text check (char_length(background) <= 10000);
alter table saire.investigations add column if not exists scope             text check (char_length(scope) <= 8000);
alter table saire.investigations add column if not exists location          text check (char_length(location) <= 200);
alter table saire.investigations add column if not exists category          text;
alter table saire.investigations add column if not exists priority          text not null default 'normal';
alter table saire.investigations add column if not exists tags              text[] not null default '{}';
alter table saire.investigations add column if not exists target_date       date;

do $$ begin
  alter table saire.investigations add constraint investigations_category_check
    check (category is null or category in ('investigative_story', 'research_project', 'public_interest', 'event_or_issue', 'research_question', 'long_term'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table saire.investigations add constraint investigations_priority_check check (priority in ('low', 'normal', 'high'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table saire.investigations add constraint investigations_tags_check check (cardinality(tags) <= 30);
exception when duplicate_object then null; end $$;

create index if not exists investigations_status_idx on saire.investigations (status);
create index if not exists investigations_tags_idx on saire.investigations using gin (tags);

-- ---------------------------------------------------------------------------------
-- 2. Repository: sources (one row per piece of material, reusable across investigations)
-- ---------------------------------------------------------------------------------
create table if not exists saire.sources (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null check (char_length(title) between 1 and 500),
  source_type         text not null default 'other' check (source_type in
                        ('web_article', 'news_report', 'website', 'pdf', 'report', 'document', 'public_record',
                         'research_paper', 'image', 'dataset', 'spreadsheet', 'transcript', 'note', 'other')),
  publisher           text check (char_length(publisher) <= 300),
  author              text check (char_length(author) <= 300),
  url                 text check (char_length(url) <= 2000),
  published_at        date,
  retrieved_at        date,
  description         text check (char_length(description) <= 8000),
  category            text check (char_length(category) <= 100),
  tags                text[] not null default '{}' check (cardinality(tags) <= 30),
  notes               text check (char_length(notes) <= 20000),
  -- verification: the status of the SOURCE, never of every statement inside it
  verification_status text not null default 'unreviewed' check (verification_status in ('unreviewed', 'reviewed', 'verified', 'questionable', 'archived')),
  verification_notes  text check (char_length(verification_notes) <= 8000),
  limitations         text check (char_length(limitations) <= 8000),
  -- an attached file (stored in the private bucket as <source id>/<file name>)
  file_path           text,
  file_name           text,
  file_mime           text,
  file_size           bigint,
  -- text pulled out of the file or page so it can be searched and given to Claude
  extracted_text      text check (char_length(extracted_text) <= 2000000),
  extraction_status   text not null default 'none' check (extraction_status in ('none', 'ok', 'failed', 'unsupported')),
  extraction_note     text check (char_length(extraction_note) <= 1000),
  -- a saved, researcher-reviewed summary (Claude output is only stored after the researcher accepts it)
  ai_summary          text check (char_length(ai_summary) <= 20000),
  search              tsvector,
  created_by          uuid not null default auth.uid() references auth.users (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists sources_search_idx on saire.sources using gin (search);
create index if not exists sources_tags_idx on saire.sources using gin (tags);
create index if not exists sources_type_idx on saire.sources (source_type);
create index if not exists sources_created_idx on saire.sources (created_at desc);

-- Keeps the search column current. Long documents are capped so the vector stays under Postgres's size limit.
create or replace function saire.sources_search_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.search :=
    setweight(to_tsvector('english', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.publisher, '') || ' ' || coalesce(new.author, '') || ' ' || array_to_string(new.tags, ' ')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.description, '') || ' ' || coalesce(new.notes, '')), 'C') ||
    setweight(to_tsvector('english', left(coalesce(new.extracted_text, ''), 400000)), 'D');
  return new;
end $$;

drop trigger if exists sources_search_trg on saire.sources;
create trigger sources_search_trg before insert or update on saire.sources
  for each row execute function saire.sources_search_update();

drop trigger if exists sources_set_updated_at on saire.sources;
create trigger sources_set_updated_at before update on saire.sources
  for each row execute function saire.set_updated_at();

-- ---------------------------------------------------------------------------------
-- 3. Investigation working tables
-- ---------------------------------------------------------------------------------
create table if not exists saire.investigation_sources (
  investigation_id uuid not null references saire.investigations (id) on delete cascade,
  source_id        uuid not null references saire.sources (id) on delete cascade,
  relevance_note   text check (char_length(relevance_note) <= 4000),  -- how this investigation uses the source
  added_by         uuid not null default auth.uid() references auth.users (id),
  added_at         timestamptz not null default now(),
  primary key (investigation_id, source_id)
);
create index if not exists investigation_sources_source_idx on saire.investigation_sources (source_id);

create table if not exists saire.research_questions (
  id               uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references saire.investigations (id) on delete cascade,
  question         text not null check (char_length(question) between 1 and 1000),
  status           text not null default 'unanswered' check (status in ('unanswered', 'researching', 'answered', 'unresolved')),
  notes            text check (char_length(notes) <= 8000),
  origin           text not null default 'researcher' check (origin in ('researcher', 'ai_suggested')),
  created_by       uuid not null default auth.uid() references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists research_questions_inv_idx on saire.research_questions (investigation_id);

create table if not exists saire.question_sources (
  question_id uuid not null references saire.research_questions (id) on delete cascade,
  source_id   uuid not null references saire.sources (id) on delete cascade,
  primary key (question_id, source_id)
);
create index if not exists question_sources_source_idx on saire.question_sources (source_id);

create table if not exists saire.findings (
  id               uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references saire.investigations (id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 500),
  description      text check (char_length(description) <= 20000),
  support          text check (char_length(support) <= 20000),
  -- never implied by where a finding came from: a source's claim is not a verified fact
  kind             text not null default 'observation' check (kind in
                     ('allegation', 'observation', 'source_claim', 'verified_fact', 'interpretation', 'hypothesis', 'unresolved')),
  confidence       text check (confidence in ('low', 'medium', 'high')),
  notes            text check (char_length(notes) <= 8000),
  question_id      uuid references saire.research_questions (id) on delete set null,
  origin           text not null default 'researcher' check (origin in ('researcher', 'ai_suggested')),
  reviewed         boolean not null default true,   -- AI-suggested findings start unreviewed until a researcher adopts them
  created_by       uuid not null default auth.uid() references auth.users (id),
  updated_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists findings_inv_idx on saire.findings (investigation_id);
create index if not exists findings_question_idx on saire.findings (question_id);

create table if not exists saire.finding_sources (
  finding_id uuid not null references saire.findings (id) on delete cascade,
  source_id  uuid not null references saire.sources (id) on delete cascade,
  excerpt    text check (char_length(excerpt) <= 8000),   -- the quotation or passage relied on
  primary key (finding_id, source_id)
);
create index if not exists finding_sources_source_idx on saire.finding_sources (source_id);

create table if not exists saire.investigation_notes (
  id               uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references saire.investigations (id) on delete cascade,
  kind             text not null default 'general' check (kind in
                     ('general', 'analysis', 'hypothesis', 'interpretation', 'lead', 'contradiction', 'question', 'meeting', 'follow_up', 'data')),
  title            text check (char_length(title) <= 300),
  body             text not null default '' check (char_length(body) <= 100000),
  done             boolean not null default false,    -- used by follow-up items
  origin           text not null default 'researcher' check (origin in ('researcher', 'ai_suggested')),
  reviewed         boolean not null default true,
  created_by       uuid not null default auth.uid() references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists investigation_notes_inv_idx on saire.investigation_notes (investigation_id);

create table if not exists saire.investigation_documents (
  id               uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references saire.investigations (id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 300),
  body             text not null default '' check (char_length(body) <= 500000),
  created_by       uuid not null default auth.uid() references auth.users (id),
  updated_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists investigation_documents_inv_idx on saire.investigation_documents (investigation_id);

create table if not exists saire.document_sources (
  document_id uuid not null references saire.investigation_documents (id) on delete cascade,
  source_id   uuid not null references saire.sources (id) on delete cascade,
  primary key (document_id, source_id)
);
create table if not exists saire.document_findings (
  document_id uuid not null references saire.investigation_documents (id) on delete cascade,
  finding_id  uuid not null references saire.findings (id) on delete cascade,
  primary key (document_id, finding_id)
);

-- ---------------------------------------------------------------------------------
-- 4. Relationships between sources (researcher-confirmed or AI-suggested, never silently mixed)
-- ---------------------------------------------------------------------------------
create table if not exists saire.source_relations (
  id         uuid primary key default gen_random_uuid(),
  source_id  uuid not null references saire.sources (id) on delete cascade,
  related_id uuid not null references saire.sources (id) on delete cascade,
  relation   text not null check (relation in
               ('similar_topic', 'same_organisation', 'same_entity', 'related_event', 'similar_claims', 'shared_dataset', 'may_contradict', 'cites')),
  note       text check (char_length(note) <= 2000),
  origin     text not null default 'researcher' check (origin in ('researcher', 'ai_suggested')),
  status     text not null default 'confirmed' check (status in ('suggested', 'confirmed', 'dismissed')),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  check (source_id <> related_id),
  unique (source_id, related_id, relation)
);
create index if not exists source_relations_related_idx on saire.source_relations (related_id);

-- ---------------------------------------------------------------------------------
-- 5. Claude conversations and the activity log
-- ---------------------------------------------------------------------------------
create table if not exists saire.ai_conversations (
  id               uuid primary key default gen_random_uuid(),
  investigation_id uuid references saire.investigations (id) on delete cascade,
  source_id        uuid references saire.sources (id) on delete cascade,
  title            text not null default 'New conversation' check (char_length(title) <= 200),
  context          jsonb not null default '{}'::jsonb,   -- e.g. which sources were selected
  created_by       uuid not null default auth.uid() references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists ai_conversations_inv_idx on saire.ai_conversations (investigation_id, updated_at desc);
create index if not exists ai_conversations_source_idx on saire.ai_conversations (source_id);

create table if not exists saire.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references saire.ai_conversations (id) on delete cascade,
  role            text not null check (role in ('user', 'assistant')),
  content         text not null check (char_length(content) <= 200000),
  citations       jsonb not null default '[]'::jsonb,    -- [{marker, kind, id, label}]
  quote_checks    jsonb not null default '[]'::jsonb,    -- [{marker, quote, found}] quotations checked against the source text
  discovered      jsonb not null default '[]'::jsonb,    -- external sources found by search, NOT yet in SAIRE
  context_used    jsonb not null default '[]'::jsonb,    -- which materials were given to Claude for this answer
  created_by      uuid not null default auth.uid() references auth.users (id),
  created_at      timestamptz not null default now()
);
create index if not exists ai_messages_conv_idx on saire.ai_messages (conversation_id, created_at);

create table if not exists saire.activity (
  id               uuid primary key default gen_random_uuid(),
  investigation_id uuid references saire.investigations (id) on delete cascade,
  source_id        uuid references saire.sources (id) on delete cascade,
  actor_id         uuid not null default auth.uid() references auth.users (id),
  type             text not null check (char_length(type) <= 60),
  summary          text not null check (char_length(summary) <= 500),
  created_at       timestamptz not null default now()
);
create index if not exists activity_inv_idx on saire.activity (investigation_id, created_at desc);
create index if not exists activity_source_idx on saire.activity (source_id, created_at desc);
create index if not exists activity_recent_idx on saire.activity (created_at desc);

-- ---------------------------------------------------------------------------------
-- 6. updated_at, and "last activity" on the investigation when its working material changes
-- ---------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['research_questions', 'findings', 'investigation_notes', 'investigation_documents', 'ai_conversations']
  loop
    execute format('drop trigger if exists %I on saire.%I', t || '_set_updated_at', t);
    execute format('create trigger %I before update on saire.%I for each row execute function saire.set_updated_at()', t || '_set_updated_at', t);
  end loop;
end $$;

create or replace function saire.touch_investigation()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update saire.investigations set updated_at = now() where id = coalesce(new.investigation_id, old.investigation_id);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['research_questions', 'findings', 'investigation_notes', 'investigation_documents', 'investigation_sources']
  loop
    execute format('drop trigger if exists %I on saire.%I', t || '_touch', t);
    execute format('create trigger %I after insert or update or delete on saire.%I for each row execute function saire.touch_investigation()', t || '_touch', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------
-- 7. Functions the app calls
-- ---------------------------------------------------------------------------------
-- Team members' names (saire.profiles is own-row-only under RLS, so a definer function exposes ONLY id, name, username
-- of TEAM accounts, and only to a team account).
create or replace function saire.team_directory()
returns table (id uuid, display_name text, username text)
language sql stable security definer set search_path = ''
as $$ select p.id, p.display_name, p.username from saire.profiles p where p.account_type = 'team' and saire.is_team() $$;

-- Rename (or, with an empty new name, remove) a tag everywhere it is used on sources or investigations.
create or replace function saire.rename_tag(p_scope text, p_old text, p_new text)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  if auth.uid() is null or not saire.is_team() then raise exception 'Not allowed.'; end if;
  if p_scope not in ('sources', 'investigations') or p_old is null or btrim(p_old) = '' then raise exception 'Invalid request.'; end if;
  p_new := nullif(lower(btrim(left(coalesce(p_new, ''), 60))), '');

  if p_scope = 'sources' then
    update saire.sources
    set tags = array(select distinct x from unnest(array_replace(tags, p_old, coalesce(p_new, p_old))) x where p_new is not null or x <> p_old)
    where p_old = any (tags);
  else
    update saire.investigations
    set tags = array(select distinct x from unnest(array_replace(tags, p_old, coalesce(p_new, p_old))) x where p_new is not null or x <> p_old)
    where p_old = any (tags);
  end if;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------------
-- 8. Privileges and Row Level Security (same model as 002: team accounts only)
-- ---------------------------------------------------------------------------------
revoke all on saire.sources, saire.investigation_sources, saire.research_questions, saire.question_sources,
  saire.findings, saire.finding_sources, saire.investigation_notes, saire.investigation_documents,
  saire.document_sources, saire.document_findings, saire.source_relations, saire.ai_conversations,
  saire.ai_messages, saire.activity from public, anon, authenticated;

grant select, insert, update, delete on saire.sources, saire.investigation_sources, saire.research_questions,
  saire.question_sources, saire.findings, saire.finding_sources, saire.investigation_notes,
  saire.investigation_documents, saire.document_sources, saire.document_findings, saire.source_relations,
  saire.ai_conversations, saire.ai_messages to authenticated;
grant select, insert on saire.activity to authenticated;   -- the log is append-only for users
grant all on all tables in schema saire to service_role;

revoke all on function saire.team_directory(), saire.rename_tag(text, text, text) from public, anon;
grant execute on function saire.team_directory(), saire.rename_tag(text, text, text) to authenticated;

alter table saire.sources                enable row level security;
alter table saire.investigation_sources  enable row level security;
alter table saire.research_questions     enable row level security;
alter table saire.question_sources       enable row level security;
alter table saire.findings               enable row level security;
alter table saire.finding_sources        enable row level security;
alter table saire.investigation_notes    enable row level security;
alter table saire.investigation_documents enable row level security;
alter table saire.document_sources       enable row level security;
alter table saire.document_findings      enable row level security;
alter table saire.source_relations       enable row level security;
alter table saire.ai_conversations       enable row level security;
alter table saire.ai_messages            enable row level security;
alter table saire.activity               enable row level security;

-- Tables with a created_by column: team can read and edit; a new row must be created in the caller's own name.
do $$
declare t text;
begin
  foreach t in array array['sources', 'research_questions', 'findings', 'investigation_notes', 'investigation_documents',
                           'source_relations', 'ai_conversations', 'ai_messages']
  loop
    execute format('drop policy if exists %I on saire.%I', t || '_select', t);
    execute format('create policy %I on saire.%I for select to authenticated using (saire.is_team())', t || '_select', t);
    execute format('drop policy if exists %I on saire.%I', t || '_insert', t);
    execute format('create policy %I on saire.%I for insert to authenticated with check (saire.is_team() and created_by = auth.uid())', t || '_insert', t);
    execute format('drop policy if exists %I on saire.%I', t || '_update', t);
    execute format('create policy %I on saire.%I for update to authenticated using (saire.is_team()) with check (saire.is_team())', t || '_update', t);
  end loop;
end $$;

-- Deleting: investigation material by any team member; a repository source only by whoever added it (others archive it).
drop policy if exists research_questions_delete on saire.research_questions;
create policy research_questions_delete on saire.research_questions for delete to authenticated using (saire.is_team());
drop policy if exists findings_delete on saire.findings;
create policy findings_delete on saire.findings for delete to authenticated using (saire.is_team());
drop policy if exists investigation_notes_delete on saire.investigation_notes;
create policy investigation_notes_delete on saire.investigation_notes for delete to authenticated using (saire.is_team());
drop policy if exists investigation_documents_delete on saire.investigation_documents;
create policy investigation_documents_delete on saire.investigation_documents for delete to authenticated using (saire.is_team());
drop policy if exists source_relations_delete on saire.source_relations;
create policy source_relations_delete on saire.source_relations for delete to authenticated using (saire.is_team());
drop policy if exists ai_conversations_delete on saire.ai_conversations;
create policy ai_conversations_delete on saire.ai_conversations for delete to authenticated using (saire.is_team() and created_by = auth.uid());
drop policy if exists ai_messages_delete on saire.ai_messages;
create policy ai_messages_delete on saire.ai_messages for delete to authenticated using (saire.is_team() and created_by = auth.uid());
drop policy if exists sources_delete on saire.sources;
create policy sources_delete on saire.sources for delete to authenticated using (saire.is_team() and created_by = auth.uid());

-- Pure link tables: team can read, add, change and remove links.
do $$
declare t text;
begin
  foreach t in array array['investigation_sources', 'question_sources', 'finding_sources', 'document_sources', 'document_findings']
  loop
    execute format('drop policy if exists %I on saire.%I', t || '_select', t);
    execute format('create policy %I on saire.%I for select to authenticated using (saire.is_team())', t || '_select', t);
    execute format('drop policy if exists %I on saire.%I', t || '_insert', t);
    execute format('create policy %I on saire.%I for insert to authenticated with check (saire.is_team())', t || '_insert', t);
    execute format('drop policy if exists %I on saire.%I', t || '_update', t);
    execute format('create policy %I on saire.%I for update to authenticated using (saire.is_team()) with check (saire.is_team())', t || '_update', t);
    execute format('drop policy if exists %I on saire.%I', t || '_delete', t);
    execute format('create policy %I on saire.%I for delete to authenticated using (saire.is_team())', t || '_delete', t);
  end loop;
end $$;
-- A link can only be added in the caller's own name where added_by exists.
drop policy if exists investigation_sources_insert on saire.investigation_sources;
create policy investigation_sources_insert on saire.investigation_sources for insert to authenticated
  with check (saire.is_team() and added_by = auth.uid());

-- Activity log: readable by the team, append-only, and only in the caller's own name.
drop policy if exists activity_select on saire.activity;
create policy activity_select on saire.activity for select to authenticated using (saire.is_team());
drop policy if exists activity_insert on saire.activity;
create policy activity_insert on saire.activity for insert to authenticated with check (saire.is_team() and actor_id = auth.uid());

-- ---------------------------------------------------------------------------------
-- 9. Storage: ONE private bucket for repository files, objects stored as `<source id>/<file name>`.
--    The policies only match this bucket id, so other buckets (Margin's, SAIRE's captures) are untouched.
-- ---------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('saire-repository', 'saire-repository', false, 52428800, array[
  'application/pdf', 'text/plain', 'text/csv', 'text/markdown', 'text/html', 'application/json',
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

drop policy if exists saire_repository_read on storage.objects;
create policy saire_repository_read on storage.objects for select to authenticated
  using (bucket_id = 'saire-repository' and saire.is_team());
drop policy if exists saire_repository_insert on storage.objects;
create policy saire_repository_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'saire-repository' and saire.is_team());
drop policy if exists saire_repository_update on storage.objects;
create policy saire_repository_update on storage.objects for update to authenticated
  using (bucket_id = 'saire-repository' and saire.is_team()) with check (bucket_id = 'saire-repository' and saire.is_team());
drop policy if exists saire_repository_delete on storage.objects;
create policy saire_repository_delete on storage.objects for delete to authenticated
  using (bucket_id = 'saire-repository' and saire.is_team());

commit;

-- =====================================================================================
-- ROLLBACK (removes ONLY what this file added; the status column stays text):
--   drop policy saire_repository_read on storage.objects;   drop policy saire_repository_insert on storage.objects;
--   drop policy saire_repository_update on storage.objects; drop policy saire_repository_delete on storage.objects;
--   delete from storage.buckets where id = 'saire-repository';        -- only if the bucket is empty
--   drop table saire.activity, saire.ai_messages, saire.ai_conversations, saire.source_relations,
--     saire.document_findings, saire.document_sources, saire.investigation_documents, saire.investigation_notes,
--     saire.finding_sources, saire.findings, saire.question_sources, saire.research_questions,
--     saire.investigation_sources, saire.sources;
--   drop function saire.team_directory(), saire.rename_tag(text, text, text), saire.touch_investigation(),
--     saire.sources_search_update();
--   alter table saire.investigations drop column research_question, drop column background, drop column scope,
--     drop column location, drop column category, drop column priority, drop column tags, drop column target_date;
-- =====================================================================================
