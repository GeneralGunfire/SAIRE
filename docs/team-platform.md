# SAIRE team platform: foundation notes

No secrets are recorded in this file or anywhere in Git.

## Account model

- Team accounts are created by an administrator only. There is no team registration page.
- Team logs in with a **username + password**. Supabase Auth needs an email, so each username maps to an internal,
  non-routable address (`<username>@team.saire.invalid`). People never see or type it. Usernames are trimmed and
  lower-cased (`lib/auth/team.ts`).
- The role lives in `saire.profiles.account_type` (`reader` | `team`). A person with only a Margin account has no
  `saire.profiles` row, so every SAIRE policy denies them.
- Passwords are handled by Supabase Auth (hashed). They never touch SAIRE tables, code, SQL or Git.

## Access control (not just hidden links)

1. `proxy.ts`: on every `/team/*` request, verifies the session with Supabase and requires a team profile.
2. `requireTeam()` (`lib/auth/team.ts`): re-checked in the workspace layout and in pages and server actions.
3. Row Level Security on every SAIRE table: requires a team profile, then investigation membership.

## Routes

| Route | Purpose |
| --- | --- |
| `/team/login` | Team login (username) |
| `/team` | Dashboard |
| `/team/investigations`, `/new`, `/[id]` | List, create, project overview |
| `/team/investigations/[id]/{sources,evidence,data,notes,writing,collaborate}` | Project modules |
| `/team/repository`, `/data`, `/analysis`, `/studio`, `/collaboration` | Scaffolded top-level modules |
| `/team/settings` | Account |

Navigation: Main (Dashboard, Investigations), Research (Repository, Data & Statistics, Analysis & Notes),
Production (Article Studio), Workspace (Team & Collaboration, Settings). See `lib/team/nav.ts`.

## Database (see `supabase/saire/`)

Run these by hand, in order, in the Supabase SQL editor. All three are safe to re-run, and none touch `public`, `auth`,
`storage` or any Margin object.

1. `001_saire_foundation.sql`: schema `saire`, `profiles`, helper functions.
2. `002_team_foundation.sql`: usernames, `investigations`, `investigation_members`, `collab_sessions`, row-level security.
3. Dashboard: Settings, Data API, Exposed schemas, add `saire`.
4. `verify.sql`: read-only checks that the objects exist and that nothing leaked outside `saire`.

Access model: every team member can see and work on every investigation (it is a two-person team). Membership
(lead/member) decides who can delete an investigation or manage its members, and is the hook for finer access later.

## Provisioning the two team accounts

`node scripts/provision-team.mjs`. It prompts (hidden) for the service-role key and the password, or reads
`SUPABASE_SERVICE_ROLE_KEY` / `SAIRE_TEAM_PASSWORD` from the environment. It checks the key reaches the SAIRE schema before
changing anything, creates missing accounts, resets passwords on existing ones, and prints no secrets.

## Screen-share integration plan (existing repo: `saire-screenshare`)

What exists: a Vite + React frontend and an Express + WebSocket server. Session data is in a local SQLite file under
`data/`. Video is peer-to-peer WebRTC with the server only relaying signalling. Identity is its own lightweight
user table.

What has to change to work inside SAIRE:

- **Identity:** replace its own users with the SAIRE team session (Supabase JWT verified by its server).
- **Storage:** SQLite is local and single-instance. Either keep it behind the service for session internals (notes,
  annotations, captures) or move them into `saire` tables later. Do not store recordings in the shared project yet.
- **Link to investigations:** `saire.collab_sessions.external_ref` holds the screen-share session code. The
  Collaborate tab creates a row, then opens or embeds the session using that reference.
- **Hosting:** it needs a long-lived WebSocket server, which the Next app does not provide. Keep it as its own service
  and embed or link to it from the Collaborate tab.
- **UI:** restyle with the SAIRE design system before embedding. Do not copy it in as-is.

Not built in this phase: the embedding itself, the session lifecycle, and the restyle.
