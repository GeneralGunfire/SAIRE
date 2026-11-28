import { supabase } from '@/lib/supabase'

export type CreateInvestigationResult = { error: string } | { id: string }

const SETUP_CODES = ['42P01', 'PGRST205', '3F000']

/** Creates an investigation. The creator becomes its lead through a database trigger. */
export async function createInvestigation(userId: string, title: string, summary: string): Promise<CreateInvestigationResult> {
  title = title.trim()
  summary = summary.trim()
  if (!title) return { error: 'Give the investigation a title.' }
  if (title.length > 200) return { error: 'The title is too long (200 characters at most).' }
  if (summary.length > 4000) return { error: 'The summary is too long.' }

  // The id is created here so we do not need to read the row back.
  const id = crypto.randomUUID()
  const { error } = await supabase
    .from('investigations')
    .insert({ id, title, summary: summary || null, status: 'draft', created_by: userId })
  if (error) {
    return {
      error: SETUP_CODES.includes(error.code ?? '')
        ? 'The database is not set up yet. Run the SAIRE migrations first.'
        : 'Could not create the investigation. Please try again.',
    }
  }
  return { id }
}
