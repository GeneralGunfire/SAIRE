import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'

import { supabase } from './db'

/** Reads a web address for the Add source form, through the saire-assistant edge function (no AI key is needed for this). */

export class AssistantError extends Error {
  constructor(message: string, readonly kind: 'not_deployed' | 'not_configured' | 'busy' | 'failed' = 'failed') {
    super(message)
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('saire-assistant', { body })
  if (error) {
    if (error instanceof FunctionsFetchError) throw new AssistantError('The assistant could not be reached. It may not be deployed yet.', 'not_deployed')
    if (error instanceof FunctionsHttpError) {
      const status = error.context?.status
      let message = ''
      try {
        message = ((await error.context.json()) as { error?: string }).error ?? ''
      } catch {
        /* no body */
      }
      if (status === 404 && !message) throw new AssistantError('The assistant is not deployed yet (function saire-assistant was not found).', 'not_deployed')
      if (status === 503) throw new AssistantError(message || 'The assistant is not set up yet.', 'not_configured')
      if (status === 429) throw new AssistantError(message || 'Claude is busy right now. Please try again.', 'busy')
      throw new AssistantError(message || 'The assistant ran into a problem. Please try again.')
    }
    throw new AssistantError('The assistant ran into a problem. Please try again.')
  }
  return data as T
}

export type PageDetails =
  | { kind: 'page'; finalUrl: string; title: string | null; publisher: string | null; author: string | null; publishedAt: string | null; description: string | null; text: string; truncated: boolean }
  | { kind: 'pdf'; title: string; note: string }
  | { kind: 'other'; note: string }

export const fetchUrl = (url: string) => call<PageDetails>({ mode: 'fetch_url', url })
