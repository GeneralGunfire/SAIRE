-- =====================================================================================
-- SAIRE Work Sessions  (003)
--
-- STATUS: PROPOSED. Run after 001 and 002. Safe to re-run (idempotent). Does not drop or alter anything that
-- already exists, and touches nothing of Margin's.
--
-- WHAT THIS ADDS
--   schema saire:
--     tables     work_sessions, work_session_participants, work_session_invites, work_session_notes,
--                work_session_annotations, work_session_captures, work_session_events
--     functions  create_work_session, join_work_session, regenerate_invite, end_work_session,
--                session_people, + helpers (is_session_participant, is_session_owner, can_access_session_topic,
--                safe_uuid, gen_invite_code)
--   SHARED INFRASTRUCTURE (additive, each scoped so it can only ever match SAIRE data):
--     * realtime.messages  two policies that only match topics beginning `saire:session:`  (private channels)
--     * storage.buckets    one private bucket `saire-session-captures`
--     * storage.objects    two policies that only match that bucket
--   Margin's tables, triggers, policies, buckets and channels are not read, changed or matched.
--
-- ACCESS MODEL (session data is PRIVATE to its participants, unlike investigations which are team-wide)
--   * Only a TEAM account can create or join a session.
--   * Only participants can read a session's data. Knowing a session id or url gives nothing.
--   * An invitation code is only a short-lived key to JOIN. It expires, can be revoked, stops working when the
--     session ends, and does not itself grant access to any data. Joining happens through a function that
--     validates it; the codes table cannot be read by anyone but the session owner.
--   * Once a session is completed it becomes read-only for everyone.
--   * The realtime channel (screen-share signalling, annotations, presence) is private: only participants of an
--     open session can subscribe to or publish on its topic.
--
-- MANUAL DASHBOARD CHECK: Realtime > Settings. Private channels need row level security on realtime.messages
-- (on by default). verify.sql reports whether it is enabled.
-- =====================================================================================

begin;

-- ---------------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------------
do $$ begin create type saire.session_state as enum ('waiting', 'live', 'completed');
exception when duplicate_object then null; end $$;
do $$ begin create type saire.participant_role as enum ('owner', 'participant');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------
create table if not exists saire.work_sessions (
  id                      uuid primary key default gen_random_uuid(),
  owner_id                uuid not null references auth.users (id),
  investigation_id        uuid references saire.investigations (id) on delete set null,
  title                   text not null check (char_length(title) between 1 and 200),
  description             text check (char_length(description) <= 2000),
  status                  saire.session_state not null default 'waiting',
  max_participants        integer not null default 2 check (max_participants between 2 and 6),
  allow_partner_annotate  boolean not null default true,
  allow_partner_notes     boolean not null default true,
  created_at              timestamptz not null default now(),
  started_at              timestamptz,
  ended_at                timestamptz,
  summary                 text check (char_length(summary) <= 4000)
);
create index if not exists work_sessions_owner_idx on saire.work_sessions (owner_id);
create index if not exists work_sessions_investigation_idx on saire.work_sessions (investigation_id);
create index if not exists work_sessions_created_idx on saire.work_sessions (created_at desc);

create table if not exists saire.work_session_participants (
  session_id  uuid not null references saire.work_sessions (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        saire.participant_role not null default 'participant',
  joined_at   timestamptz not null default now(),
  left_at     timestamptz,
  primary key (session_id, user_id)
);
create index if not exists work_session_participants_user_idx on saire.work_session_participants (user_id);

create table if not exists saire.work_session_invites (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references saire.work_sessions (id) on delete cascade,
  code        text not null unique check (code ~ '^[0-9A-F]{10}$'),
  created_by  uuid not null references auth.users (id),
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists work_session_invites_session_idx on saire.work_session_invites (session_id);

create table if not exists saire.work_session_notes (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references saire.work_sessions (id) on delete cascade,
  author_id   uuid not null references auth.users (id),
  kind        text not null default 'note' check (kind in ('note', 'task')),
  body        text not null default '' check (char_length(body) <= 4000),
  done        boolean not null default false,
  at_seconds  integer check (at_seconds >= 0),           -- timestamp: seconds since the session started
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists work_session_notes_session_idx on saire.work_session_notes (session_id, created_at);

create table if not exists saire.work_session_annotations (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references saire.work_sessions (id) on delete cascade,
  author_id   uuid not null references auth.users (id),
  tool        text not null check (tool in ('pen', 'highlighter', 'arrow', 'circle', 'rect', 'text')),
  color       text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  stroke      numeric not null default 0.004 check (stroke between 0.0005 and 0.05),
  data        jsonb not null,                              -- normalised 0..1 coordinates (+ text)
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists work_session_annotations_session_idx on saire.work_session_annotations (session_id, created_at);

create table if not exists saire.work_session_captures (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references saire.work_sessions (id) on delete cascade,
  created_by    uuid not null references auth.users (id),
  title         text not null check (char_length(title) between 1 and 200),
  storage_path  text not null,
  width         integer not null check (width > 0),
  height        integer not null check (height > 0),
  created_at    timestamptz not null default now()
);
create index if not exists work_session_captures_session_idx on saire.work_session_captures (session_id, created_at);

create table if not exists saire.work_session_events (
  id          bigint generated always as identity primary key,
  session_id  uuid not null references saire.work_sessions (id) on delete cascade,
  actor_id    uuid references auth.users (id),
  type        text not null check (char_length(type) between 1 and 40),
  meta        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists work_session_events_session_idx on saire.work_session_events (session_id, created_at);

drop trigger if exists work_session_notes_updated on saire.work_session_notes;
create trigger work_session_notes_updated before update on saire.work_session_notes
  for each row execute function saire.set_updated_at();

-- ---------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------
create or replace function saire.safe_uuid(p text)
returns uuid language plpgsql immutable set search_path = ''
as $$ begin return p::uuid; exception when others then return null; end $$;

create or replace function saire.is_session_participant(p_session uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from saire.work_session_participants
                     where session_id = p_session and user_id = auth.uid()) $$;

create or replace function saire.is_session_owner(p_session uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from saire.work_sessions where id = p_session and owner_id = auth.uid()) $$;

-- Open = not completed. Writes are only allowed while a session is open.
create or replace function saire.session_is_open(p_session uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from saire.work_sessions where id = p_session and status <> 'completed') $$;

-- Can this user add to the session's notes / draw? (owner always; partners if the owner allows it)
create or replace function saire.can_write_notes(p_session uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from saire.work_sessions s
                     where s.id = p_session and s.status <> 'completed'
                       and saire.is_team()
                       and exists (select 1 from saire.work_session_participants p where p.session_id = s.id and p.user_id = auth.uid())
                       and (s.owner_id = auth.uid() or s.allow_partner_notes)) $$;

create or replace function saire.can_annotate(p_session uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from saire.work_sessions s
                     where s.id = p_session and s.status <> 'completed'
                       and saire.is_team()
                       and exists (select 1 from saire.work_session_participants p where p.session_id = s.id and p.user_id = auth.uid())
                       and (s.owner_id = auth.uid() or s.allow_partner_annotate)) $$;

-- Realtime topic guard: `saire:session:<uuid>`. Only participants of an OPEN session pass.
create or replace function saire.can_access_session_topic(p_topic text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare v uuid;
begin
  if p_topic is null or p_topic !~ '^saire:session:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  v := substr(p_topic, 15)::uuid;
  return saire.is_team() and saire.is_session_participant(v) and saire.session_is_open(v);
end $$;

-- Random 10-hex-character invitation code (CSPRNG via gen_random_uuid()).
create or replace function saire.gen_invite_code()
returns text language sql volatile set search_path = ''
as $$ select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) $$;

-- ---------------------------------------------------------------------------------
-- Functions the app calls (SECURITY DEFINER, validated inside). Generic error text on purpose.
-- ---------------------------------------------------------------------------------
create or replace function saire.create_work_session(
  p_title text, p_description text default null, p_investigation uuid default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_code text;
begin
  if auth.uid() is null or not saire.is_team() then raise exception 'Not allowed.'; end if;
  if p_title is null or char_length(btrim(p_title)) = 0 then raise exception 'A title is required.'; end if;

  insert into saire.work_sessions (owner_id, title, description, investigation_id)
  values (auth.uid(), btrim(left(p_title, 200)), nullif(btrim(left(p_description, 2000)), ''), p_investigation)
  returning id into v_id;

  insert into saire.work_session_participants (session_id, user_id, role) values (v_id, auth.uid(), 'owner');

  v_code := saire.gen_invite_code();
  insert into saire.work_session_invites (session_id, code, created_by, expires_at)
  values (v_id, v_code, auth.uid(), now() + interval '24 hours');

  insert into saire.work_session_events (session_id, actor_id, type) values (v_id, auth.uid(), 'session_created');
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

create or replace function saire.join_work_session(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_code text; v_inv saire.work_session_invites; v_sess saire.work_sessions; v_count int;
begin
  if auth.uid() is null or not saire.is_team() then raise exception 'Invalid or expired invitation.'; end if;

  v_code := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
  select * into v_inv from saire.work_session_invites
   where code = v_code and revoked_at is null and expires_at > now();
  if not found then raise exception 'Invalid or expired invitation.'; end if;

  select * into v_sess from saire.work_sessions where id = v_inv.session_id for update;
  if not found or v_sess.status = 'completed' then raise exception 'Invalid or expired invitation.'; end if;

  if exists (select 1 from saire.work_session_participants where session_id = v_sess.id and user_id = auth.uid()) then
    update saire.work_session_participants set left_at = null where session_id = v_sess.id and user_id = auth.uid();
    return v_sess.id;                                   -- already in: rejoining is fine, no duplicate row
  end if;

  select count(*) into v_count from saire.work_session_participants where session_id = v_sess.id;
  if v_count >= v_sess.max_participants then raise exception 'Invalid or expired invitation.'; end if;

  insert into saire.work_session_participants (session_id, user_id, role) values (v_sess.id, auth.uid(), 'participant');
  if v_sess.status = 'waiting' then
    update saire.work_sessions set status = 'live', started_at = now() where id = v_sess.id;
  end if;
  insert into saire.work_session_events (session_id, actor_id, type) values (v_sess.id, auth.uid(), 'participant_joined');
  return v_sess.id;
end $$;

create or replace function saire.regenerate_invite(p_session uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare v_code text;
begin
  if not (saire.is_session_owner(p_session) and saire.session_is_open(p_session)) then raise exception 'Not allowed.'; end if;
  update saire.work_session_invites set revoked_at = now() where session_id = p_session and revoked_at is null;
  v_code := saire.gen_invite_code();
  insert into saire.work_session_invites (session_id, code, created_by, expires_at)
  values (p_session, v_code, auth.uid(), now() + interval '24 hours');
  insert into saire.work_session_events (session_id, actor_id, type) values (p_session, auth.uid(), 'invite_regenerated');
  return v_code;
end $$;

-- The owner sees the current invitation code for an open session (the table itself is not readable).
create or replace function saire.current_invite(p_session uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select to_jsonb(i) - 'id' - 'session_id' - 'created_by' - 'created_at' - 'revoked_at'
  from saire.work_session_invites i
  where i.session_id = p_session and i.revoked_at is null and i.expires_at > now()
    and saire.is_session_owner(p_session) and saire.session_is_open(p_session)
  order by i.created_at desc limit 1
$$;

create or replace function saire.end_work_session(p_session uuid, p_summary text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not (saire.is_session_owner(p_session) and saire.session_is_open(p_session)) then raise exception 'Not allowed.'; end if;
  update saire.work_sessions
     set status = 'completed', ended_at = now(), summary = nullif(btrim(left(p_summary, 4000)), '')
   where id = p_session;
  update saire.work_session_invites set revoked_at = now() where session_id = p_session and revoked_at is null;
  update saire.work_session_participants set left_at = now() where session_id = p_session and left_at is null;
  insert into saire.work_session_events (session_id, actor_id, type) values (p_session, auth.uid(), 'session_ended');
end $$;

-- Who is in a session, with names. (profiles is own-row-only under RLS, so this needs definer rights.)
create or replace function saire.session_people(p_session uuid)
returns table (user_id uuid, role saire.participant_role, display_name text, username text, joined_at timestamptz, left_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.user_id, p.role, pr.display_name, pr.username, p.joined_at, p.left_at
  from saire.work_session_participants p
  left join saire.profiles pr on pr.id = p.user_id
  where p.session_id = p_session and saire.is_session_participant(p_session)
  order by p.joined_at
$$;

-- ---------------------------------------------------------------------------------
-- Privileges (closed by default, opened narrowly)
-- ---------------------------------------------------------------------------------
revoke all on saire.work_sessions, saire.work_session_participants, saire.work_session_invites,
              saire.work_session_notes, saire.work_session_annotations, saire.work_session_captures,
              saire.work_session_events from public, anon, authenticated;

grant select on saire.work_sessions, saire.work_session_participants, saire.work_session_captures,
                saire.work_session_events, saire.work_session_notes, saire.work_session_annotations to authenticated;
grant insert on saire.work_session_notes, saire.work_session_annotations, saire.work_session_captures,
                saire.work_session_events to authenticated;
grant update (body, done, deleted_at) on saire.work_session_notes to authenticated;
grant update (deleted_at) on saire.work_session_annotations to authenticated;
-- No direct access at all to work_session_invites: codes are only handled by the functions above.

revoke all on function saire.safe_uuid(text), saire.is_session_participant(uuid), saire.is_session_owner(uuid),
  saire.session_is_open(uuid), saire.can_write_notes(uuid), saire.can_annotate(uuid), saire.can_access_session_topic(text),
  saire.gen_invite_code(), saire.create_work_session(text, text, uuid), saire.join_work_session(text),
  saire.regenerate_invite(uuid), saire.current_invite(uuid), saire.end_work_session(uuid, text), saire.session_people(uuid)
  from public, anon;
grant execute on function saire.safe_uuid(text), saire.is_session_participant(uuid), saire.is_session_owner(uuid),
  saire.session_is_open(uuid), saire.can_write_notes(uuid), saire.can_annotate(uuid), saire.can_access_session_topic(text),
  saire.create_work_session(text, text, uuid), saire.join_work_session(text), saire.regenerate_invite(uuid),
  saire.current_invite(uuid), saire.end_work_session(uuid, text), saire.session_people(uuid) to authenticated;

grant usage on schema saire to service_role;
grant all on all tables in schema saire to service_role;

-- ---------------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------------
alter table saire.work_sessions            enable row level security;
alter table saire.work_session_participants enable row level security;
alter table saire.work_session_invites     enable row level security;   -- no policies: functions only
alter table saire.work_session_notes       enable row level security;
alter table saire.work_session_annotations enable row level security;
alter table saire.work_session_captures    enable row level security;
alter table saire.work_session_events      enable row level security;

drop policy if exists ws_select on saire.work_sessions;
create policy ws_select on saire.work_sessions for select to authenticated
  using (saire.is_team() and saire.is_session_participant(id));

drop policy if exists wsp_select on saire.work_session_participants;
create policy wsp_select on saire.work_session_participants for select to authenticated
  using (saire.is_team() and saire.is_session_participant(session_id));

-- notes: any participant (subject to the owner's setting) can add and edit; nothing is ever hard-deleted
drop policy if exists wsn_select on saire.work_session_notes;
create policy wsn_select on saire.work_session_notes for select to authenticated
  using (saire.is_team() and saire.is_session_participant(session_id));
drop policy if exists wsn_insert on saire.work_session_notes;
create policy wsn_insert on saire.work_session_notes for insert to authenticated
  with check (author_id = auth.uid() and saire.can_write_notes(session_id));
drop policy if exists wsn_update on saire.work_session_notes;
create policy wsn_update on saire.work_session_notes for update to authenticated
  using (saire.can_write_notes(session_id)) with check (saire.can_write_notes(session_id));

drop policy if exists wsa_select on saire.work_session_annotations;
create policy wsa_select on saire.work_session_annotations for select to authenticated
  using (saire.is_team() and saire.is_session_participant(session_id));
drop policy if exists wsa_insert on saire.work_session_annotations;
create policy wsa_insert on saire.work_session_annotations for insert to authenticated
  with check (author_id = auth.uid() and saire.can_annotate(session_id));
drop policy if exists wsa_update on saire.work_session_annotations;
create policy wsa_update on saire.work_session_annotations for update to authenticated
  using (saire.can_annotate(session_id)) with check (saire.can_annotate(session_id));

drop policy if exists wsc_select on saire.work_session_captures;
create policy wsc_select on saire.work_session_captures for select to authenticated
  using (saire.is_team() and saire.is_session_participant(session_id));
drop policy if exists wsc_insert on saire.work_session_captures;
create policy wsc_insert on saire.work_session_captures for insert to authenticated
  with check (created_by = auth.uid() and saire.is_team() and saire.is_session_participant(session_id) and saire.session_is_open(session_id));

drop policy if exists wse_select on saire.work_session_events;
create policy wse_select on saire.work_session_events for select to authenticated
  using (saire.is_team() and saire.is_session_participant(session_id));
drop policy if exists wse_insert on saire.work_session_events;
create policy wse_insert on saire.work_session_events for insert to authenticated
  with check (actor_id = auth.uid() and saire.is_team() and saire.is_session_participant(session_id) and saire.session_is_open(session_id));

-- ---------------------------------------------------------------------------------
-- Realtime (private channels). Additive policies on a shared table: they ONLY match topics that start with
-- `saire:session:` and pass the participant check, so they cannot grant access to anything else.
-- ---------------------------------------------------------------------------------
drop policy if exists saire_session_realtime_read on realtime.messages;
create policy saire_session_realtime_read on realtime.messages for select to authenticated
  using (saire.can_access_session_topic((select realtime.topic())));

drop policy if exists saire_session_realtime_write on realtime.messages;
create policy saire_session_realtime_write on realtime.messages for insert to authenticated
  with check (saire.can_access_session_topic((select realtime.topic())));

-- ---------------------------------------------------------------------------------
-- Storage: a private bucket for capture images, objects stored as `<session id>/<file>.png`.
-- ---------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('saire-session-captures', 'saire-session-captures', false, 10485760, array['image/png'])
on conflict (id) do nothing;

drop policy if exists saire_captures_read on storage.objects;
create policy saire_captures_read on storage.objects for select to authenticated
  using (bucket_id = 'saire-session-captures'
         and saire.is_team()
         and saire.is_session_participant(saire.safe_uuid((storage.foldername(name))[1])));

drop policy if exists saire_captures_write on storage.objects;
create policy saire_captures_write on storage.objects for insert to authenticated
  with check (bucket_id = 'saire-session-captures'
              and saire.is_team()
              and saire.is_session_participant(saire.safe_uuid((storage.foldername(name))[1]))
              and saire.session_is_open(saire.safe_uuid((storage.foldername(name))[1])));

commit;

-- ROLLBACK (removes ONLY what this file added):
--   drop policy saire_session_realtime_read on realtime.messages;  drop policy saire_session_realtime_write on realtime.messages;
--   drop policy saire_captures_read on storage.objects;            drop policy saire_captures_write on storage.objects;
--   delete from storage.buckets where id = 'saire-session-captures';   -- only if the bucket is empty
--   drop table saire.work_session_events, saire.work_session_captures, saire.work_session_annotations,
--              saire.work_session_notes, saire.work_session_invites, saire.work_session_participants, saire.work_sessions;
--   drop type saire.participant_role, saire.session_state;
--   (then drop the helper and RPC functions listed in the header)
