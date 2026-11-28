# Investigations and Research Repository: setup

Nothing here has been run against the SAIRE database or deployed. These are the exact steps, in order. Everything is
scoped to SAIRE (schema `saire`, one private storage bucket, one edge function). Nothing touches Margin.

The Supabase project connected to Claude Code's tools in development is **Forged's** (`jtvrvgqlgburffagfxru`), not
SAIRE's (`ztpvnopjekngjefvdwxl`). Run the steps below against SAIRE's project only.

## 1. Database (required)

In the SAIRE project's SQL editor, run, in order, if not already run: `001`, `002`, `003`, then:

`supabase/saire/004_research.sql`

It is one transaction and safe to re-run. It:

- changes `saire.investigations.status` from an enum to text with the lifecycle
  `proposed, active, researching, analysis, writing, review, completed, archived` and maps old rows
  (`draft` to `proposed`, `paused` to `active`, `complete` to `completed`);
- adds research fields to `saire.investigations`;
- creates the research tables (sources, questions, findings, notes, drafts, links, relations, conversations, activity),
  all with Row Level Security that requires a team account;
- creates `saire.team_directory()` (names of team accounts, team accounts only) and `saire.rename_tag()`;
- creates the private storage bucket `saire-repository` and four policies that only match that bucket.

Then run `supabase/saire/verify_004.sql` (read-only) and check the expected counts in its comments.

The app shows a "database is not set up" notice until this has been run.

## 2. The assistant (required for Claude, URL reading)

Claude and "read this web address" need the edge function, because the browser must never hold the Anthropic key.

```bash
supabase link --project-ref ztpvnopjekngjefvdwxl
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...        # never commit this
supabase functions deploy saire-assistant
```

Optional secrets:

| Secret | Effect |
| --- | --- |
| `ANTHROPIC_MODEL` | Model to use. Default `claude-sonnet-5-5`. |
| `EXTERNAL_SEARCH=1` | Lets Claude use web search when the researcher ticks the box. Needs web search enabled on the Anthropic account. Anything it finds is shown separately for review. |

Without the function the app still works completely; the Claude panels say plainly that the assistant is not
deployed, and adding a web address falls back to entering the details by hand.

How it stays safe:

- It reads research material with the **caller's own login**, so Claude only receives what that team member could
  already read. It refuses non-team accounts.
- Every answer is built from numbered material (`[S1]`, `[F1]`, `[N1]`, `[Q1]`). Markers Claude invents are shown as
  unknown. Quotations are checked against the source text and flagged if they are not there.
- Claude can only suggest. Questions, findings, leads, tags and relationships are saved only after the researcher
  accepts them, and Claude can never propose a "verified fact".
- Web addresses are fetched server-side with protection against private and internal addresses.

## 2b. Data & Statistics (005)

Run `supabase/saire/005_data.sql` (after 004), then `verify_005.sql`. It adds `datasets`, `analyses`,
`investigation_datasets` and `recent_items`, all team-only under Row Level Security. Data files go in the existing
private bucket under `datasets/<id>/`. It also replaces `touch_investigation()` with a version that is safe on DELETE.

Then **redeploy** the function (`supabase functions deploy saire-assistant`): it gained a `data_chat` mode. In that mode
Claude is given the column profile and a few sample rows, and a `calculate` tool that runs the same engine the screens
use on the dataset's real rows. It must call the tool for any figure it states; the answer lists every calculation,
flags figures that are in no calculation, and flags citations that do not exist. A dataset over 25 MB (stored) is
refused for Claude; the rest of Data & Statistics still works.

## 2c. Analysis & Notes (006) and Article Studio (007)

Run `supabase/saire/006_notes.sql`, then `verify_006.sql`; then `supabase/saire/007_articles.sql`, then `verify_007.sql`.

- 006 keeps every existing note where it is (`saire.investigation_notes`), makes `investigation_id` optional so a note can
  stand alone, adds rich content, tags, pin and archive, and adds `saire.note_links` (what a note is about).
  **Run it before using the new app build**: the Notes tab filters on the new `archived` column.
- 007 adds `articles`, `article_versions` (never edited or deleted), `article_comments`, `article_reviews`, `article_claims`.

Redeploy the function again (`supabase functions deploy saire-assistant`): it gained `claim_check` (what do the linked
sources say about each claim? Claude reports, a person sets the status) and an extraction kind `claims`.

How Article Studio keeps itself honest:

- A review applies to the exact text sent for review. If the text changes afterwards, the reviewer's answer is refused and
  a changed approved article cannot be published without a new review.
- The author cannot review their own article.
- Claims marked "not supported" or "disputed" block publication; unchecked or bare "supported" claims warn.
- Claude's text is only added when asked, labelled "not yet reviewed", and a version is saved first.

## 2d. Team & Collaboration (008) and Settings (009)

Run `supabase/saire/008_team.sql`, then `verify_008.sql`; then `supabase/saire/009_settings.sql`, then `verify_009.sql`.

**Before 008, read this.** It makes the EARLIEST team account an administrator if there is none. Check it is the right person
(`select id, username, team_role from saire.profiles where account_type = 'team'`) and change it if not:
`update saire.profiles set team_role = 'admin' where username = '<name>';`

What 008 does: adds roles (admin, editor, researcher, viewer), `active` and `must_change_password` to `saire.profiles`; makes an
inactive account a non-team account to every policy; refuses every write from a viewer on every SAIRE table and on the repository
bucket (restrictive policies, added beside the existing ones, nothing existing is edited); lets only editors and admins approve or
publish an article; adds `saire.notifications`; and adds `assignee` and `due_date` to notes. Work Sessions tables are not
touched. The app keeps working before 008 (everyone is shown as a researcher, there are no alerts).

**Deploy the account service** (it needs the service-role key, which Supabase provides to Edge Functions itself; nothing is added
to the front end):

```bash
supabase functions deploy saire-admin
```

It creates team accounts (a temporary password is shown to the administrator once, never stored, and the person must choose their
own at first sign-in), resets passwords, and switches accounts on and off (it also bans the login). Only an active administrator
can call it. If the project has a trigger on `auth.users` that is meant for another app (Margin), review
`optional_margin_trigger_guard.sql` first, because creating a login fires every trigger on that table.

What 009 does: `user_settings` (start page, text size, reduce motion, alerts to hide) and `workspace_settings` (Claude on or off for
everyone, publish only with a clean checklist). Redeploy `saire-assistant` once more: it now refuses while an administrator has
switched Claude off.

There is no email or text-message channel anywhere. People are told things under the bell in SAIRE only.

## 2e. Story pages (010)

Run `supabase/saire/010_stories.sql` (after 007 and 008), then `verify_010.sql`. It adds `format`, `pages` and `design` to
`articles`, `pages` and `design` to `article_versions`, and `article_assets` (uploaded pictures; the files go in the private
`saire-repository` bucket under `articles/<article id>/`). Existing articles stay documents. No function needs redeploying.

A story is an article made of designed pages: text, pictures, shapes and charts from saved analyses, with page numbers,
header and footer, themes, a present mode, and HTML and print-to-PDF export. Reviews cover the layout as well as the words.

## 3. Front end

`.env.local` needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the anon key only). Then `npm run dev`.

## What was and was not verified

See the completion report. In short: the app logic is exercised end to end against a mock of Supabase; the migration,
the real row-level security, storage, the edge function and Claude itself have **not** been run.
