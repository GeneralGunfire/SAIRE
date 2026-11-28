# SAIRE

South African Institute for Research & Examination: public site, reader login and the team workspace.

Stack: React 18, Vite 5, React Router 6, Tailwind 4, motion, Supabase (schema `saire`).

```bash
npm install
npm run dev      # http://127.0.0.1:5175
npm test         # vitest
npm run build    # tsc -b && vite build
```

Create `.env.local` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. See `docs/team-platform.md` for the account
model and database setup, and `supabase/saire/` for the migrations (run by hand, in order).
