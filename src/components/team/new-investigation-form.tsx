import { useState } from 'react'

import { Link, useNavigate } from 'react-router-dom'

import { useMe } from '@/lib/auth/auth'
import { createInvestigation } from '@/lib/team/actions'

const field =
  'border-input bg-white w-full rounded-lg border px-4 text-sm outline-none transition-colors focus-visible:border-foreground'

export function NewInvestigationForm() {
  const me = useMe()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    setPending(true)
    setError(null)
    const result = await createInvestigation(me.id, String(data.get('title') ?? ''), String(data.get('summary') ?? ''))
    if ('error' in result) {
      setError(result.error)
      setPending(false)
      return
    }
    navigate(`/team/investigations/${result.id}`)
  }

  return (
    <form onSubmit={onSubmit} className='mt-12 flex max-w-xl flex-col gap-6'>
      <div>
        <label htmlFor='title' className='text-sm font-medium'>
          Title
        </label>
        <input id='title' name='title' required maxLength={200} autoFocus className={`${field} mt-2 h-12`} placeholder='What is this investigation about?' />
      </div>
      <div>
        <label htmlFor='summary' className='text-sm font-medium'>
          Summary <span className='text-muted-foreground font-normal'>(optional)</span>
        </label>
        <textarea id='summary' name='summary' rows={4} maxLength={4000} className={`${field} mt-2 py-3`} placeholder='A sentence or two on the question and why it matters.' />
      </div>

      {error && (
        <p role='alert' className='text-destructive text-sm'>
          {error}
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
        <Link to='/team/investigations' className='text-muted-foreground hover:text-foreground text-sm'>
          Cancel
        </Link>
      </div>
    </form>
  )
}
