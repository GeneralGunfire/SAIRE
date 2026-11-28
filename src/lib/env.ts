/** Is Supabase configured? Kept apart from the client itself so the public pages can check it without downloading the client. */
export const configured = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
