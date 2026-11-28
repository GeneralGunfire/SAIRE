import { supabase } from '../research/db'

export type NavCounts = { tasks: number; reviews: number }

/** Small numbers for the sidebar: notes given to me that are not done, and articles waiting for someone else's review. */
export async function navCounts(meId: string, canReview: boolean): Promise<NavCounts> {
  const [t, r] = await Promise.all([
    supabase.from('investigation_notes').select('id', { count: 'exact', head: true }).eq('assignee', meId).eq('done', false).eq('archived', false),
    canReview ? supabase.from('articles').select('id', { count: 'exact', head: true }).eq('status', 'review').eq('archived', false).neq('created_by', meId) : Promise.resolve({ count: 0, error: null }),
  ])
  return { tasks: t.error ? 0 : (t.count ?? 0), reviews: r.error ? 0 : (r.count ?? 0) }
}
