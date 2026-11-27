'use server'

import { randomUUID } from 'node:crypto'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { requireTeam } from '@/lib/auth/team'
import { createClient } from '@/lib/supabase/server'

export type CreateInvestigationResult = { error: string } | undefined

export async function createInvestigation(
  _prev: CreateInvestigationResult,
  formData: FormData
): Promise<CreateInvestigationResult> {
  const me = await requireTeam()

  const title = String(formData.get('title') ?? '').trim()
  const summary = String(formData.get('summary') ?? '').trim()
  if (!title) return { error: 'Give the investigation a title.' }
  if (title.length > 200) return { error: 'The title is too long (200 characters at most).' }
  if (summary.length > 4000) return { error: 'The summary is too long.' }

  // The id is created here so we do not need to read the row back (the creator becomes its lead via a trigger).
  const id = randomUUID()
  const supabase = await createClient()
  const { error } = await supabase
    .from('investigations')
    .insert({ id, title, summary: summary || null, status: 'draft', created_by: me.id })

  if (error) {
    return {
      error:
        error.code === '42P01' || error.code === 'PGRST205' || error.code === '3F000'
          ? 'The database is not set up yet. Run the SAIRE migrations first.'
          : 'Could not create the investigation. Please try again.'
    }
  }

  revalidatePath('/team')
  revalidatePath('/team/investigations')
  redirect(`/team/investigations/${id}`)
}
