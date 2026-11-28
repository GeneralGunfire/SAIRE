# End-to-end check against a Supabase test double

`e2e.cjs` drives the built app in Chromium (Playwright) and answers every Supabase call itself from `mock.cjs`
(auth, PostgREST tables, RPC, storage and the `saire-assistant` function). It checks the app's own behaviour:
login, the route guard, every Investigations and Repository flow, honest handling of failures.

It does **not** test the real database, row-level security, storage, the deployed edge function or Claude.

```bash
npm run build && npx vite preview --port 5176 &
npm i --no-save playwright-core            # once
CHROME_PATH=/path/to/chrome node tests/e2e/e2e.cjs
```

Further scripts, run the same way against the same mock:

- `data.cjs`: Data & Statistics (import, prepare steps, analysis, charts, saved analyses, Claude calculations, investigation links)
- `notes.cjs`: Analysis & Notes (rich editor, autosave, references and links, conflicts, Claude)
- `articles.cjs`: Article Studio (workflow, claims and evidence, comments, versions, review rules, publishing, export)
- `team.cjs`: Team & Collaboration (accounts, roles, viewer read-only, activity, alerts, tasks, forced password change)
- `settings.cjs`: Settings (profile, appearance, start page, alerts, password, export, workspace switches, status)
- `story.cjs`: Story pages in Article Studio (page editor, elements, pictures, page numbers, themes, present, export, review lock)
- `reader.cjs`: the public reader site (home, articles, reading settings, saving and lists, subjects, investigations, portrait-locked stories, search, withdrawn pieces, feedback, closed registration, account page, mobile). It answers the `reader_*` database functions itself, so it needs no sign-in.
- `sweep.cjs`: layout sweep. Opens every public and team page at phone, tablet and desktop widths and fails if anything overflows sideways or a script error is raised. No screenshots.

The Claude/AI features were removed from the workspace, so steps in the older scripts that exercised them have been removed too.
- `look.cjs`: workspace colours and layout choices (look, accent, full-window, page pictures, reset, no leakage onto the reader site) and readable drop-down rows.
