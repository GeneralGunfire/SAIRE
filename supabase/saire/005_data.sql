-- =====================================================================================
-- SAIRE Data & Statistics  (005)
--
-- STATUS: PROPOSED. NOT EXECUTED. Review, then run by hand in the Supabase SQL editor, after 001 to 004.
--
-- Everything is in schema `saire`. Files go in the existing private bucket `saire-repository` (created in 004), under
-- `datasets/<dataset id>/`, so no new storage policies are needed. Nothing in `public`, `auth`, other buckets, or any
-- Margin object is created, altered or dropped.
--
-- ACCESS MODEL: same as 004. Every policy requires saire.is_team(); rows record who created them; a dataset can only be
-- deleted by whoever added it (everyone else archives it).
--
-- OBJECTS CREATED (schema saire)
--   tables  datasets, analyses, investigation_datasets, recent_items
--   function touch_investigation() replaced with a version that is safe on DELETE (the 004 version read NEW there)
--   trigger touch_investigation on investigation_datasets and analyses (an investigation's "last activity" follows its data)
-- =====================================================================================

begin;

-- ---------------------------------------------------------------------------------
-- Datasets. The imported data is stored once, unchanged, as `data_path` (processed from the original file, which is kept
-- as `original_path`). Everything a researcher does to it afterwards is a list of `steps` that is replayed on top, so the
-- original import is never altered and every change can be reviewed or undone.
-- ---------------------------------------------------------------------------------
create table if not exists saire.datasets (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (char_length(title) between 1 and 300),
  description    text check (char_length(description) <= 8000),
  source_name    text check (char_length(source_name) <= 300),     -- who published or supplied the data
  source_url     text check (char_length(source_url) <= 2000),
  data_type      text not null default 'imported' check (data_type in ('imported', 'manual', 'derived')),
  tags           text[] not null default '{}' check (cardinality(tags) <= 30),
  coverage_start date,                                             -- the period the data covers, where known
  coverage_end   date,
  row_count      integer check (row_count >= 0),                   -- rows in the stored (base) data
  col_count      integer check (col_count >= 0),
  columns        jsonb not null default '[]'::jsonb,               -- [{name, type, label?, note?}]
  steps          jsonb not null default '[]'::jsonb,               -- the transformation pipeline applied to the base data
  import_notes   jsonb not null default '[]'::jsonb,               -- what the import found and changed, kept for provenance
  original_path  text,
  original_name  text,
  original_mime  text,
  original_size  bigint,
  data_path      text,
  parent_id      uuid references saire.datasets (id) on delete set null,   -- a derived dataset points at what it came from
  notes          text check (char_length(notes) <= 20000),
  archived       boolean not null default false,
  created_by     uuid not null default auth.uid() references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists datasets_created_idx on saire.datasets (created_at desc);
create index if not exists datasets_tags_idx on saire.datasets using gin (tags);
create index if not exists datasets_parent_idx on saire.datasets (parent_id);

drop trigger if exists datasets_set_updated_at on saire.datasets;
create trigger datasets_set_updated_at before update on saire.datasets for each row execute function saire.set_updated_at();

-- ---------------------------------------------------------------------------------
-- Saved analyses: the CONFIGURATION (what was asked of which dataset), not a picture of the answer. `snapshot` keeps the
-- result as it stood when saved, so a later change to the data is visible rather than silently different.
-- ---------------------------------------------------------------------------------
create table if not exists saire.analyses (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (char_length(title) between 1 and 300),
  dataset_id       uuid not null references saire.datasets (id) on delete cascade,
  investigation_id uuid references saire.investigations (id) on delete set null,
  question_id      uuid references saire.research_questions (id) on delete set null,
  config           jsonb not null,                                  -- analysis spec, filters, grouping and chart settings
  interpretation   text check (char_length(interpretation) <= 20000),
  notes            text check (char_length(notes) <= 20000),
  snapshot         jsonb,                                           -- {columns, rows (capped), rowCount, savedAt, datasetRows}
  steps_at_save    jsonb not null default '[]'::jsonb,              -- the working-copy steps the result was based on
  created_by       uuid not null default auth.uid() references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists analyses_dataset_idx on saire.analyses (dataset_id);
create index if not exists analyses_investigation_idx on saire.analyses (investigation_id);
create index if not exists analyses_updated_idx on saire.analyses (updated_at desc);

drop trigger if exists analyses_set_updated_at on saire.analyses;
create trigger analyses_set_updated_at before update on saire.analyses for each row execute function saire.set_updated_at();

-- A dataset can serve many investigations; removing the link never deletes the dataset.
create table if not exists saire.investigation_datasets (
  investigation_id uuid not null references saire.investigations (id) on delete cascade,
  dataset_id       uuid not null references saire.datasets (id) on delete cascade,
  question_id      uuid references saire.research_questions (id) on delete set null,
  note             text check (char_length(note) <= 4000),
  added_by         uuid not null default auth.uid() references auth.users (id),
  added_at         timestamptz not null default now(),
  primary key (investigation_id, dataset_id)
);
create index if not exists investigation_datasets_dataset_idx on saire.investigation_datasets (dataset_id);

-- "Recently opened", per person. Own rows only.
create table if not exists saire.recent_items (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('dataset', 'analysis', 'note', 'article', 'investigation', 'source')),
  item_id    uuid not null,
  opened_at  timestamptz not null default now(),
  primary key (user_id, kind, item_id)
);
create index if not exists recent_items_user_idx on saire.recent_items (user_id, opened_at desc);

-- Safer version of the 004 trigger function: on DELETE only OLD exists, so NEW must never be read there.
create or replace function saire.touch_investigation()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if tg_op = 'DELETE' then v_id := old.investigation_id; else v_id := new.investigation_id; end if;
  if v_id is not null then update saire.investigations set updated_at = now() where id = v_id; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['investigation_datasets', 'analyses']
  loop
    execute format('drop trigger if exists %I on saire.%I', t || '_touch', t);
    execute format('create trigger %I after insert or update or delete on saire.%I for each row execute function saire.touch_investigation()', t || '_touch', t);
  end loop;
end $$;
-- touch_investigation() reads new.investigation_id / old.investigation_id; analyses.investigation_id may be null, which updates nothing.

-- ---------------------------------------------------------------------------------
-- Privileges and Row Level Security
-- ---------------------------------------------------------------------------------
revoke all on saire.datasets, saire.analyses, saire.investigation_datasets, saire.recent_items from public, anon, authenticated;
grant select, insert, update, delete on saire.datasets, saire.analyses, saire.investigation_datasets, saire.recent_items to authenticated;
grant all on all tables in schema saire to service_role;

alter table saire.datasets               enable row level security;
alter table saire.analyses               enable row level security;
alter table saire.investigation_datasets enable row level security;
alter table saire.recent_items           enable row level security;

drop policy if exists datasets_select on saire.datasets;
create policy datasets_select on saire.datasets for select to authenticated using (saire.is_team());
drop policy if exists datasets_insert on saire.datasets;
create policy datasets_insert on saire.datasets for insert to authenticated with check (saire.is_team() and created_by = auth.uid());
drop policy if exists datasets_update on saire.datasets;
create policy datasets_update on saire.datasets for update to authenticated using (saire.is_team()) with check (saire.is_team());
drop policy if exists datasets_delete on saire.datasets;
create policy datasets_delete on saire.datasets for delete to authenticated using (saire.is_team() and created_by = auth.uid());

drop policy if exists analyses_select on saire.analyses;
create policy analyses_select on saire.analyses for select to authenticated using (saire.is_team());
drop policy if exists analyses_insert on saire.analyses;
create policy analyses_insert on saire.analyses for insert to authenticated with check (saire.is_team() and created_by = auth.uid());
drop policy if exists analyses_update on saire.analyses;
create policy analyses_update on saire.analyses for update to authenticated using (saire.is_team()) with check (saire.is_team());
drop policy if exists analyses_delete on saire.analyses;
create policy analyses_delete on saire.analyses for delete to authenticated using (saire.is_team());

drop policy if exists investigation_datasets_select on saire.investigation_datasets;
create policy investigation_datasets_select on saire.investigation_datasets for select to authenticated using (saire.is_team());
drop policy if exists investigation_datasets_insert on saire.investigation_datasets;
create policy investigation_datasets_insert on saire.investigation_datasets for insert to authenticated with check (saire.is_team() and added_by = auth.uid());
drop policy if exists investigation_datasets_update on saire.investigation_datasets;
create policy investigation_datasets_update on saire.investigation_datasets for update to authenticated using (saire.is_team()) with check (saire.is_team());
drop policy if exists investigation_datasets_delete on saire.investigation_datasets;
create policy investigation_datasets_delete on saire.investigation_datasets for delete to authenticated using (saire.is_team());

drop policy if exists recent_items_own on saire.recent_items;
create policy recent_items_own on saire.recent_items for all to authenticated
  using (saire.is_team() and user_id = auth.uid()) with check (saire.is_team() and user_id = auth.uid());

commit;

-- =====================================================================================
-- ROLLBACK (removes ONLY what this file added):
--   drop table saire.recent_items, saire.investigation_datasets, saire.analyses, saire.datasets;
--   -- then delete the objects under datasets/ in the saire-repository bucket (Storage UI) if you want the files gone too.
-- =====================================================================================
