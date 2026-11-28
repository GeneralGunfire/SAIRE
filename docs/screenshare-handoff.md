# Work Sessions / screen sharing: handoff

Written for whoever builds this next. Read all of it before changing anything. No secrets are recorded here.

## 1. The ask

Build SAIRE's **screen-sharing feature ("Work Sessions") properly**, inside the Team workspace. Two team members
(Rajen, Huzayfa) share a screen, point at things, mark it up, take shared notes and keep captures.

A first version was built on the old Next.js app and **deleted on purpose** because its usability was poor. It
mostly worked on paper (it passed its tests) but was unpleasant to use. Do **not** resurrect it. Use it only as a
source of verified maths (section 8). The owner's priority is that it feels good to use. Correctness of the
transport and a calm, large, sharp viewing experience matter more than the number of features.

## 2. Hard rules

- **Margin isolation.** The Supabase project is shared with a separate app, Margin. Never touch Margin's tables,
  triggers, policies, buckets, functions or auth configuration. All SAIRE data lives in the `saire` schema.
  Never create SAIRE objects in `public`.
- **The SQL already run is final.** The owner has executed `001`, `002`, `003` and
  `optional_margin_trigger_guard.sql`. **Never edit those files.** Any database change is a **new, numbered,
  idempotent migration** (`supabase/saire/004_...sql`, then `005`, and so on), written for the owner to review and
  run in the Supabase SQL editor. The assistant has **no admin connection** to the project; the only Supabase tool
  that may be connected points at a different project. Verify the target before trusting any such tool, and
  never use it on this project's data.
- **Secrets.** The service-role key never goes in the browser bundle, in Git, or in a file. Anything that needs a
  secret (for example minting a media-server token) must run server-side, e.g. a Supabase Edge Function. Do not
  commit `.env*`. Env vars are `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (public anon key only).
- **Privacy.** The only live media is the screen/window/tab the user picks in the browser's own prompt. Never
  request camera or microphone. Never capture audio. Never record automatically. Always show a visible "you are
  sharing" indicator with a Stop button.
- **No fake completion.** Do not show fake participants, fake connection status or simulated success. If something
  cannot be done, say so and mark it.
- **Git.** Work on the current branch. Do not push to `main` or force-push without the owner asking. Do not commit
  the loose images in the repo root, `filestructure.txt`, or `supabase/saire/optional_margin_trigger_guard.sql`
  (it contains Margin's function code and the repo is public).
- Other Claude sessions may be editing this folder at the same time. Check `git status` first. Do not touch files
  you did not need to.

## 3. Current state of the app

- **Stack:** Vite + React 19 + React Router (`react-router-dom`) + Tailwind 4 + TypeScript. Tests: Vitest
  (`npm test`). Scripts: `npm run dev`, `npm run build` (`tsc -b && vite build`). There is **no server** any more,
  so no server actions. Anything privileged needs an Edge Function or similar.
- **Routing:** `src/App.tsx`. Team pages are children of `/team` (`WorkspaceLayout`). Placeholders for unbuilt areas
  are driven by `src/lib/team/nav.ts` and `src/pages/team/Misc.tsx`.
- **Nav:** `src/lib/team/nav.ts`. There is currently **no** Work Sessions entry and the investigation "Collaborate"
  tab was removed. Re-add both when the feature is ready.
- **Auth:** Team log in with a username (mapped internally to an email) + password. See `src/lib/auth/`. Roles live
  in `saire.profiles.account_type` (`reader` | `team`). Only a team account may use Work Sessions.
- **Supabase client:** `src/lib/supabase.ts`. Fenced to schema `saire`, its own session storage key.
- **Headers/CSP:** `vercel.json`. `connect-src` currently allows only `'self'` and the Supabase host. **A media
  server or TURN host must be added to `connect-src`** (HTTPS and WSS), and `media-src` may need `blob:`.
  The existing `Permissions-Policy` sets `camera=()` and `microphone=()`; leave it. Screen capture needs no policy.
- **Design system:** warm-white background, charcoal primary, Inter, thin borders, restrained colour, 0.5rem radius,
  existing components in `src/components/ui` and `src/components/team`. White, calm, productivity-tool feel. Not
  a dark video-call interface, not a generic SaaS dashboard.
- **Dashboard:** the Work Sessions panel and links were removed in the rebuild. Re-add a small entry point later.

## 4. Database state (already applied; assume it exists)

From `003_work_sessions.sql` (tables are **unused** now; no app code reads them):

- Tables in `saire`: `work_sessions`, `work_session_participants`, `work_session_invites`, `work_session_notes`,
  `work_session_annotations`, `work_session_captures`, `work_session_events`.
- Functions (all `SECURITY DEFINER`, validated inside, generic error text): `create_work_session`,
  `join_work_session(code)`, `regenerate_invite`, `current_invite`, `end_work_session`, `session_people`, plus helpers
  `is_session_participant`, `is_session_owner`, `session_is_open`, `can_write_notes`, `can_annotate`,
  `can_access_session_topic`, `safe_uuid`, `gen_invite_code`.
- Row-level security on every table. Session data is **private to participants** (not team-wide). The invites table
  has no direct access at all; codes only move through the functions. A completed session is read-only.
- Realtime: policies on `realtime.messages` for private channels named `saire:session:<uuid>`.
- Storage: private bucket `saire-session-captures`, PNG only, 10 MB, objects at `<session id>/<file>.png`, policies
  by participant.
- Those security rules were **tested against the live database** (38 checks, all passing). Do not weaken them.
- There are `[TEST]` sessions in the owner's data from that testing.

**Decision to make first:** reuse this schema, or supersede it. The model is reasonable (sessions, participants,
short-lived invite codes, notes with timestamps and tasks, captures, events). If the chosen media approach changes
what is stored, add a `004` migration; do not edit `003`. Be deliberate about notes/annotation persistence: the old
version saved every stroke forever and sent live strokes over Supabase Realtime. See section 5.

## 5. Why the first version was poor (research-backed, my assessment)

The owner reported poor usability without detail. These are the likely causes, matched to what the research says:

1. **No TURN relay, no recovery.** It used free public STUN only and had no ICE restart or "perfect negotiation".
   In one (2017, single-platform) dataset about 17% of peer-to-peer calls needed a relay and about 9% of connections
   attempted an ICE restart. Reconnection is a core feature, not an extra.
2. **Blurry text.** It set no `degradationPreference`, `contentHint` or bitrate. Chrome defaults screen shares to
   `maintain-resolution`; Safari does not, and screen sharing there can start very low-resolution.
3. **Sharing the wrong surface.** It set none of Chrome's `getDisplayMedia` options (`selfBrowserSurface:
   "exclude"` avoids the "hall of mirrors"; `surfaceSwitching: "include"` adds "share this tab instead").
4. **Realtime limits.** Live cursors and pen strokes went through Supabase Realtime. On the free plan that is about
   100 messages/second per project and 20 presence messages/second; over the limit clients are disconnected.
   Pointer and ink traffic belongs on a WebRTC data channel (peer-to-peer or via the media server), not a database
   realtime service.
5. **Interaction model.** Every stroke was permanent, colour was chosen by hand, and a busy toolbar sat above a
   small stage. Tuple's drawing **fades after a few seconds** and each person gets an automatic colour; Zoom lets the
   sharer allow or forbid viewer annotation and shows annotators' names.

## 6. Research summary

Sources are linked; treat vendor claims as claims.

- Production products send screen video through an **SFU** (a server that forwards streams). Plain peer-to-peer
  works for tiny groups but pushes reliability work onto you.
  [LiveKit SFU](https://docs.livekit.io/concepts/livekit-sfu/),
  [architecture overview](https://www.indiehackers.com/post/webrtc-architecture-explained-p2p-vs-sfu-vs-mcu-vs-xdn-e9d8cc60f2).
  LiveKit routes everything through its server, even for two people; there is no peer-to-peer mode.
- Reconnection: the [perfect negotiation pattern](https://blog.mozilla.org/webrtc/perfect-negotiation-in-webrtc/)
  and [ICE restarts](https://medium.com/@fippo/ice-restarts-5d759caceda6). TURN relay use:
  [Fippo's analysis](https://medium.com/@fippo/what-kind-of-turn-server-is-being-used-d67dbfc2ff5d) (dated, one platform).
- Screen quality: set `degradationPreference` explicitly (a [WebKit bug](https://bugs.webkit.org/show_bug.cgi?id=312472)
  shows Safari starting very low-res); consider `contentHint: "detail"`/`"text"`. `maxBitrate` via `setParameters`
  has browser-specific quirks; test it. **No source confirmed a recommended screen-share frame rate**, so measure.
- `getDisplayMedia` options and the browser support caveats (Chrome-only for several):
  [Chrome docs](https://developer.chrome.com/docs/web-platform/screen-sharing-controls).
- Interaction: [Tuple painting](https://docs.tuple.app/article/28-collaborative-painting) (auto colours, fade-out),
  [Zoom annotation](https://developers.zoom.us/docs/video-sdk/windows/share/annotation/) (sharer controls viewer
  annotation, names shown). Pop's latency claim is [vendor-reported](https://techcrunch.com/2020/03/24/screen-screensharing).
- Cost: [Cloudflare Realtime](https://developers.cloudflare.com/realtime/sfu/pricing) SFU + TURN share 1,000 GB/month
  free, then $0.05/GB egress; STUN is free. [LiveKit Cloud](https://livekit.com/pricing) has a free Build plan that is a
  hard cap; **its exact limits were not verified**, so check the live pricing page.
- Not found: how Google Meet or Tuple achieve their latency; remote *control* of the sharer's machine is native-app
  territory and is out of scope for a browser.

## 7. Recommended direction (confirm with the owner before building)

**Primary: LiveKit** (open-source SFU, hosted or self-hosted; `livekit-client` works in a Vite SPA). It supplies the
relay (TURN), reconnection, publishing defaults, and data channels (lossy mode suits cursors). A token must be
minted per join with a server secret, so add **one Supabase Edge Function** that: checks the caller's session is a team
account and a participant of an open session (call the existing `is_session_participant`/`join_work_session` logic),
then returns a short-lived LiveKit token scoped to that session's room. The owner deploys Edge Functions; the assistant
cannot.

Alternatives, with trade-offs:
- **Cloudflare Realtime** (SFU + TURN): generous free tier, lower-level API, more code to own.
- **Hand-built peer-to-peer + managed TURN**: viable for exactly two people, but you must implement perfect
  negotiation, ICE restart, TURN credentials, quality tuning and a data channel yourself.

Whichever is chosen: keep Supabase for identity, sessions, notes, captures and the archive. Use the media layer for
video and the live pointer/ink.

## 8. What from the old code is worth keeping

The old code is **not** in the working tree. It lives in git at commit `2c0b830` (also on GitHub `main` history):
`git show 2c0b830:lib/work-sessions/annotations.ts` and so on (old paths had no `src/`).

Worth reusing (these were tested in a real browser and passed):
- `lib/work-sessions/annotations.ts`: normalised 0..1 coordinates; `contentRect` (letterbox maths); shape rendering
  (pen, highlighter, arrow, circle, rect, text); eraser `hitShape`.
- `lib/work-sessions/capture.ts`: capture = draw the video frame plus annotations at native resolution; PNG; clipboard;
  download.
- The notes model (one row per note/task, timestamps, autosave debounce) and the event timeline concept.

Do **not** reuse: its WebRTC manager, the Supabase-Realtime signalling/ink transport, the toolbar-heavy layout.

## 9. UX principles (the part that went wrong)

- **Viewing first.** The shared screen is the page: as large and sharp as the window allows, auto-fit, a fullscreen
  option, controls that get out of the way. Panels are secondary and collapsible.
- **Starting a share is two clicks.** Obvious "Share screen". The invite flow should be effortless (code or link).
- **Always-clear state.** Connecting / live / reconnecting must be real and visible. If the picture drops, say so and
  recover automatically.
- **Pointer by default.** Each person has a named, automatically coloured pointer. Drawing is short-lived by
  default (fades), with an option to keep. The sharer decides whether viewers may draw.
- **Sharp text beats frame rate** for this use. Make that a deliberate, tested setting.
- **Do not let someone share the tab they are viewing in** (hall of mirrors). Offer "share this tab instead" where
  supported.
- Accessible: real buttons, labels, focus states, keyboard reachable, reduced-motion respected, no horizontal overflow.
- Desktop-first, usable on a narrower window. Screen *sharing* itself is desktop-only in practice; viewing on mobile
  is a nice-to-have.

## 10. Feature scope (original spec, prioritised)

Phase 1, must feel great: create a session; invite by code/link; join (with validation, expiry, duplicate-safe);
waiting state; presence; **share screen; viewer sees it large and sharp; stop sharing (in-app and via the browser's
own control); automatic reconnection; visible indicator; end session**.

Phase 2: named pointers; short-lived annotation (pen, highlighter, arrow, shapes, text, eraser, undo/redo, clear with
confirmation); sharer-controlled permission.

Phase 3: shared notes with autosave, save status, action items, timestamps; capture (with annotations, preview, name,
save, download, copy); activity timeline; archive (search/filter, notes, tasks, captures).

Deferred unless it can be done reliably and securely: **recording** (storage cost, consent, chunk upload).

## 11. Testing expectations

- `npm run build` and `npm test` must pass; add Vitest tests for pure logic (annotation maths, invite parsing).
- **Database/security tests against the live project**, as before: sign in as the two team accounts through the public
  API (anon key + each user's password), and check row-level security, the realtime channel and storage. The owner
  holds the team passwords: **ask for them; never write them to a file**. Label any data you create `[TEST]`.
- **Two real browser sessions.** A headless browser cannot capture a real screen (it returns no frames), so use a
  synthetic stream (e.g. `canvas.captureStream()`) to test the transport end to end and say plainly that the real
  picker was not exercised. Test: join, share, see, stop, reconnect (toggle offline), end, archive.
- Prove camera and microphone are never requested (wrap `getUserMedia`/`getDisplayMedia` and assert).
- Do not claim a test passed that was not run. Distinguish what was run locally from what needs the owner's browser.

## 12. Open questions to put to the owner at the start

1. Confirm LiveKit (or the alternative) and who creates the account/project and deploys the Edge Function.
2. Self-hosted or LiveKit Cloud (cost and the free-tier cap)?
3. Should drawing fade by default, and may viewers draw by default?
4. Reuse `003`'s schema, or add `004` to reshape it? (Existing `[TEST]` rows can stay.)
5. Is Safari a supported viewer/sharer? (Affects quality settings and testing.)

## 13. Definition of done

A teammate can start a session, invite the other person, share a screen that the other person sees large and sharp
within seconds, point at things, stop, rejoin after a drop, end the session, and find the notes and captures in the
archive. Access control verified against the live database. Build and tests pass. A short, honest report states what
was verified and what is still manual.
