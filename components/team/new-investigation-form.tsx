'use client'

import { useActionState } from 'react'

import Link from 'next/link'

import { createInvestigation } from '@/lib/team/actions'

const field =
  'border-input bg-white w-full rounded-lg border px-4 text-sm outline-none transition-colors focus-visible:border-foreground'

export function NewInvestigationForm() {
  const [state, action, pending] = useActionState(createInvestigation, undefined)

  return (
    <form action={action} className='mt-12 flex max-w-xl flex-col gap-6'>
      <div>
        <label htmlFor='title' className='text-sm font-medium'>
          Title
        </label>
        <input id='title' name='title' required maxLength={200} className={`${field} mt-2 h-12`} placeholder='What is this investigation about?' />
      </div>
      <div>
        <label htmlFor='summary' className='text-sm font-medium'>
          Summary <span className='text-muted-foreground font-normal'>(optional)</span>
        </label>
        <textarea id='summary' name='summary' rows={4} maxLength={4000} className={`${field} mt-2 py-3`} placeholder='A sentence or two on the question and why it matters.' />
      </div>

      {state?.error && (
        <p role='alert' className='text-destructive text-sm'>
          {state.error}
        </p>
      )}

      <div className='flex items-center gap-3'>
        <button
          type='submit'
          disabled={pending}
          className='bg-primary text-primary-foreground hover:bg-primary/85 h-11 rounded-lg px-5 text-sm font-medium transition-colors disabled:opacity-60'
        >
          {pending ? 'Creating…' : 'Create investigation'}
        </button>
        <Link href='/team/investigations' className='text-muted-foreground hover:text-foreground text-sm'>
          Cancel
        </Link>
      </div>
    </form>
  )
}
