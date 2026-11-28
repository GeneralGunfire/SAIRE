# The reader site

The reader site (`/read`) is the public side of SAIRE. It is separate from the team workspace (`/team`) and reads only what an
editor has deliberately published.

## What you need to do first (nothing here has been run against the live database)

1. Run `supabase/saire/011_readers.sql` in the SQL editor (after 001 to 010), then `verify_011.sql` and check every row says `ok`.
2. Nothing public exists until an editor publishes something: Article Studio → an approved article → Review tab → **Publish to readers**.
3. Optional: add subjects and public investigation pages on **Team → Publishing**.
4. Deploy the `saire-admin` edge function if you want to add team members from the Team page. (`saire-assistant` is only used to read
   a web address when adding a source; no AI key is needed. The Claude/AI features were removed from the workspace.)

## How a reader gets content

* Readers (signed in or not) call read-only database functions: `reader_catalogue`, `reader_publication`, `reader_topics`,
  `reader_investigations`, `reader_investigation`, `reader_search`, `reader_config`, `reader_submit_feedback`.
  `anon` has no table access at all; it can only run those eight functions.
* They return a **public copy** (`saire.publications`) written by `publish_article()`. Drafts, notes, claims, comments, reviews,
  sources and datasets are never reachable. Charts carry only the saved result of their analysis.
* Pictures used in a published story are copied into a public bucket (`saire-published`) when it is published.
* **Unpublishing**: "Take down" removes it everywhere at once (page, search, recommendations); "Withdraw with a note" leaves a public
  notice at the same address. Archiving or deleting the article takes the public copy down too. Moving a published article back to
  "Needs changes" does **not** change what readers see until the update is approved and published.
* Publishing needs an editor or administrator, an *approved* article, and is always an explicit action. Nothing is published by saving,
  approving or by any tool.

## Accounts, and why sign-up is closed

Reader accounts live in the sign-in table shared with Margin. Margin has a trigger there that (a) refuses new accounts once it has two
users and (b) adds Margin records for every new account. SAIRE cannot change that safely (it is Margin's), and the earlier "reserved
accounts" guard only works for addresses an administrator lists in advance, so it cannot cover public sign-up. Therefore:

* **Sign-up is off by default** (`workspace_settings.reader_accounts = false`). The register page says so plainly. An administrator can
  switch it on in **Settings → Workspace**; do that only after Margin's trigger has been dealt with or SAIRE has its own project.
* **Sign-in, password reset and account pages are built** and work for any reader account that exists. Password-reset email needs the
  Supabase project's email service to be configured; if it is not, the page says the email could not be sent.
* **Without an account everything still works.** Saved pieces, reading lists, followed subjects, history, search history and reading
  settings are kept in the browser. If the reader later signs in, what was on the device is added to the account once.
* With an account, the same data is stored in `reader_*` tables with own-row policies (`user_id = auth.uid()`).

## What readers get

Home (masthead, lead story, latest, investigations, subjects, continue reading, suggestions with reasons), Latest with filters, Subjects
and subject pages (introduction, investigations, related subjects), Investigation pages (background, timeline, published work), search
(full text, suggestions, filters, related searches, local history), articles (typography, contents, progress, numbered sources, updates and
corrections, read aloud, share, section links, save, follow, report a problem), visual stories (portrait stays portrait, scroll or one page
at a time, plain-text version), library (saved, lists, following, updates since last visit, history), account (reading settings,
personalisation, download or delete data, password, sign out everywhere), and a "How we work" page.

Reading settings: six backgrounds (Paper, White, Sepia, Grey, Dark, Night), five typefaces (Inter and three similar sans faces, one
serif), five text sizes, three line spacings and column widths, focus mode, progress bar, hyphenation.

## Not offered, on purpose or because it cannot be real yet

* **Newsletter / email or push alerts**: there is no email service behind the site. Followed subjects show as updates inside the library.
* **Public comments**: they need moderation the team cannot staff. Readers send private feedback to the editors instead (Team → Publishing → Reader feedback).
* **Popularity or "trending"**: readership is not measured.
* **Scheduled publishing**: not built. **Account deletion by the reader**: not built (they can delete all their data).
* **Link previews on social sites**: this is a single-page app; page titles and sharing tags are set in the browser, so services that
  read the raw page will not see them. Real previews need server-side rendering or pre-rendering.
* **Profile pictures**: built (SQL 012). Readers and team members can add one in their settings.

## Checks

`npx vitest run` (unit tests), `npm run build`, and the browser checks in `tests/e2e` (see its README): `reader.cjs` drives the reader
site against a stand-in for the database functions; `sweep.cjs` measures every main page at phone, tablet and desktop widths for sideways
overflow. They test the app's behaviour, not the real database, row-level security or storage.
