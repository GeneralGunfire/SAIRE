'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

import { requireTeam } from '@/lib/auth/team'
import { createClient } from '@/lib/supabase/server'

export type ActionResult = { error: string } | undefined

const SETUP = 'Work Sessions are not set up yet. Run the SAIRE database migrations first.'
const isSetupError = (e: { code?: string }) => ['PGRST202', 'PGRST205', 'PGRST106', '42P01', '3F000'].includes(e.code ?? '')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function createWorkSession(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireTeam()
  const title = String(formData.get('title') ?? '').trim()
  const description = String(formData.get('description') ?? '').trim()
  const investigation = String(formData.get('investigation') ?? '').trim()

  if (!title) return { error: 'Give the session a title.' }
  if (title.length > 200) return { error: 'The title is too long (200 characters at most).' }
  if (description.length > 2000) return { error: 'The description is too long.' }
  if (investigation && !UUID.test(investigation)) return { error: 'That investigation is not valid.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('create_work_session', {
    p_title: title,
    p_description: description || null,
    p_investigation: investigation || null
  })
  if (error) return { error: isSetupError(error) ? SETUP : 'Could not create the session. Please try again.' }

  revalidatePath('/team/work-sessions')
  redirect(`/team/work-sessions/${(data as { id: string }).id}`)
}

export async function joinWorkSession(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireTeam()
  const code = String(formData.get('code') ?? '').trim()
  if (!code) return { error: 'Enter an invitation code.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('join_work_session', { p_code: code })
  if (error) return { error: isSetupError(error) ? SETUP : 'That invitation is invalid or has expired.' }

  revalidatePath('/team/work-sessions')
  redirect(`/team/work-sessions/${data as string}`)
}
