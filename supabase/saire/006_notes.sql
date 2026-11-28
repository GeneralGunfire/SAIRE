-- =====================================================================================
-- SAIRE 006: Analysis & Notes
--
-- Turns investigation notes into a workspace-wide notes system WITHOUT moving any data:
--   * saire.investigation_notes keeps every existing row. investigation_id becomes optional (a note can stand alone),
--     and notes gain rich content, tags, pinning and archiving.
--   * saire.note_links connects a note to the things it is about (sources, datasets, analyses, findings, questions,
--     other notes). Targets are not foreign keys (they live in different tables); the app shows a link whose target
--     has gone as "no longer available".
-- Run after 005. Safe to re-run. Touches only schema saire. Never edit this file once it has been run.
--
-- Rollback (only if nothing depends on it):
--   drop table saire.note_links;
--   alter table saire.investigation_notes drop column content, drop column tags, drop column pinned, drop column archived;
--   -- (investigation_id stays optional; set it back to NOT NULL only after deleting or assigning standalone notes)
-- =====================================================================================

begin;

alter table saire.investigation_notes alter column investigation_id drop not null;

alter table saire.investigation_notes
  add column if not exists content  jsonb,                          -- the rich document (editor JSON); body keeps a plain-text copy for search and for Claude
  add column if not exists tags     text[]  not null default '{}',
  add column if not exists pinned   boolean not null default false,
  add column if not exists archived boolean not null default false;

create index if not exists investigation_notes_created_idx on saire.investigation_notes (created_at desc);
create index if not exists investigation_notes_tags_idx on saire.investigation_notes using gin (tags);

create table if not exists saire.note_links (
  note_id     uuid not null references saire.investigation_notes (id) on delete cascade,
  target_kind text not null check (target_kind in ('source', 'dataset', 'analysis', 'finding', 'question', 'note', 'investigation')),
  target_id   uuid not null,
  label       text check (char_length(label) <= 300),               -- what it was called when it was linked
  added_by    uuid not null default auth.uid() references auth.users (id),
  added_at    timestamptz not null default now(),
  primary key (note_id, target_kind, target_id)
);
create index if not exists note_links_target_idx on saire.note_links (target_kind, target_id);

revoke all on saire.note_links from public, anon, authenticated;
grant select, insert, update, delete on saire.note_links to authenticated;
alter table saire.note_links enable row level security;

drop policy if exists note_links_select on saire.note_links;
create policy note_links_select on saire.note_links for select to authenticated using (saire.is_team());
drop policy if exists note_links_insert on saire.note_links;
create policy note_links_insert on saire.note_links for insert to authenticated with check (saire.is_team() and added_by = auth.uid());
drop policy if exists note_links_update on saire.note_links;
create policy note_links_update on saire.note_links for update to authenticated using (saire.is_team()) with check (saire.is_team());
drop policy if exists note_links_delete on saire.note_links;
create policy note_links_delete on saire.note_links for delete to authenticated using (saire.is_team());

commit;
