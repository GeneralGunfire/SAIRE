import { useEffect, useState } from 'react'

import { Link, useNavigate } from 'react-router-dom'

import { blankInput, InvestigationForm } from '@/components/research/investigation-form'
import { btn, Notice, useAction, useTeam } from '@/components/research/ui'
import { PageHeader } from '@/components/team/ui'
import { useMe } from '@/lib/auth/auth'
import { createInvestigation, type InvInput } from '@/lib/research/investigations'
import { useTitle } from '@/lib/use-title'

export default function InvestigationNewPage() {
  useTitle('New investigation — SAIRE Team')
  const me = useMe()
  const navigate = useNavigate()
  const { people } = useTeam()
  const [value, setValue] = useState<InvInput>(blankInput())
  const [members, setMembers] = useState<string[]>([])
  const act = useAction()

  // The title is the only required field, so the form is ready to submit as soon as one is typed.
  useEffect(() => {
    document.getElementById('inv-title')?.focus()
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const id = await act.run(() => createInvestigation(me.id, value, members))
    if (id) navigate(`/team/investigations/${id}`)
  }

  return (
    <>
      <PageHeader title='New investigation' description='Start with a title. Everything else can be added as the research develops.' />
      <form onSubmit={submit} className='mt-10 max-w-2xl space-y-6'>
        <InvestigationForm value={value} onChange={setValue} people={people} members={members} onMembers={setMembers} meId={me.id} />
        {act.error && <Notice>{act.error}</Notice>}
        <div className='flex items-center gap-4'>
          <button type='submit' className={btn} disabled={act.pending || !value.title.trim()}>
            {act.pending ? 'Creating…' : 'Create investigation'}
          </button>
          <Link to='/team/investigations' className='text-muted-foreground hover:text-foreground text-sm'>
            Cancel
          </Link>
        </div>
      </form>
    </>
  )
}
