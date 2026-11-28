# SAIRE: notes for Claude Code sessions

SAIRE is a React 18 + Vite 5 single-page app (React Router 6, Tailwind 4 via `@tailwindcss/vite`, `motion`, `lucide-react`,
Supabase). It uses the same stack as DEXA Forged. It is **not** a Next.js app any more: there is no server rendering,
no server actions and no proxy. Data access is the Supabase browser client under Row Level Security.

- Source is in `src/`; `@` is the alias for `src`. Pages are in `src/pages`, routes in `src/App.tsx`.
- Env: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (anon key only; never a service-role key).
- The Supabase project is shared with Margin. Everything SAIRE lives in schema `saire` (the client is fenced to it).
  Never touch `public`, `auth` or any Margin object.
- Database changes are SQL files in `supabase/saire/` that the user runs by hand. Never edit one that has been run.
- Style: Inter only, plain British English, black/white/grey on warm white with amber used sparingly, red only for problems.
- Before committing run `npx vitest run`, `npx tsc -b` and `npm run build`.
