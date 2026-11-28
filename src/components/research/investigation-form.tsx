import { useEffect, useState } from 'react'
import { DatePicker } from '@/components/ui/date-picker'

import { ChevronDown } from 'lucide-react'

import { listTags } from '@/lib/research/investigations'
import { CATEGORIES, INVESTIGATION_STATUSES, PRIORITIES, type Investigation, type Person } from '@/lib/research/types'
import type { InvInput } from '@/lib/research/investigations'
import { cn } from '@/lib/utils'

import { Field, input, Select, TagInput, textarea } from './ui'

export const blankInput = (): InvInput => ({ title: '', summary: '', research_question: '', background: '', objectives: '', scope: '', location: '', category: '', status: 'proposed', priority: 'normal', tags: [], target_date: '' })

export const fromInvestigation = (i: Investigation): InvInput => ({
  title: i.title, summary: i.summary ?? '', research_question: i.research_question ?? '', background: i.background ?? '', objectives: i.objectives ?? '', scope: i.scope ?? '',
  location: i.location ?? '', category: i.category ?? '', status: i.status, priority: i.priority, tags: i.tags ?? [], target_date: i.target_date ?? '',
})

/**
 * One form for creating and editing. Only the title is required: everything else can be filled in as the research
 * develops, so "More detail" starts closed when creating.
 */
export function InvestigationForm({
  value,
  onChange,
  people,
  members,
  onMembers,
  meId,
  detailOpen,
}: {
  value: InvInput
  onChange: (v: InvInput) => void
  people?: Person[]
  members?: string[]
  onMembers?: (ids: string[]) => void
  meId?: string
  detailOpen?: boolean
}) {
  const [more, setMore] = useState(detailOpen ?? false)
  const [tags, setTags] = useState<string[]>([])
  useEffect(() => {
    listTags().then(t => setTags(t.map(x => x[0])), () => setTags([]))
  }, [])
  const set = <K extends keyof InvInput>(k: K, v: InvInput[K]) => onChange({ ...value, [k]: v })

  return (
    <div className='space-y-5'>
      <Field label='Title' htmlFor='inv-title'>
        <input id='inv-title' data-autofocus className={cn(input, 'h-12 text-base')} value={value.title} maxLength={200} onChange={e => set('title', e.target.value)} placeholder='What is this investigation about?' required />
      </Field>
      <Field label='Short description' htmlFor='inv-summary' hint='One or two sentences for the list view. Optional.'>
        <textarea id='inv-summary' className={textarea} rows={2} maxLength={4000} value={value.summary ?? ''} onChange={e => set('summary', e.target.value)} />
      </Field>
      <Field label='Primary research question' htmlFor='inv-rq' hint='The one question this work is trying to answer.'>
        <textarea id='inv-rq' className={textarea} rows={2} maxLength={2000} value={value.research_question ?? ''} onChange={e => set('research_question', e.target.value)} />
      </Field>

      <div className='grid gap-4 sm:grid-cols-3'>
        <Field label='Type' htmlFor='inv-cat'>
          <Select id='inv-cat' value={value.category ?? ''} onChange={v => set('category', v)} options={CATEGORIES} placeholder='Not set' />
        </Field>
        <Field label='Status' htmlFor='inv-status'>
          <Select id='inv-status' value={value.status ?? 'proposed'} onChange={v => set('status', v || 'proposed')} options={INVESTIGATION_STATUSES} />
        </Field>
        <Field label='Priority' htmlFor='inv-prio'>
          <Select id='inv-prio' value={value.priority ?? 'normal'} onChange={v => set('priority', v || 'normal')} options={PRIORITIES} />
        </Field>
      </div>

      <button type='button' onClick={() => setMore(m => !m)} aria-expanded={more} className='text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-sm font-medium'>
        <ChevronDown className={cn('size-4 transition-transform', more && 'rotate-180')} aria-hidden='true' />
        {more ? 'Less detail' : 'More detail: background, objectives, scope, place, tags, target date, team'}
      </button>

      {more && (
        <div className='space-y-5 border-l-2 pl-5'>
          <Field label='Background and context' htmlFor='inv-bg'>
            <textarea id='inv-bg' className={textarea} rows={4} maxLength={10000} value={value.background ?? ''} onChange={e => set('background', e.target.value)} />
          </Field>
          <Field label='Objectives' htmlFor='inv-obj' hint='What this investigation should establish.'>
            <textarea id='inv-obj' className={textarea} rows={3} maxLength={8000} value={value.objectives ?? ''} onChange={e => set('objectives', e.target.value)} />
          </Field>
          <Field label='Scope' htmlFor='inv-scope' hint='What is in, and what is out.'>
            <textarea id='inv-scope' className={textarea} rows={3} maxLength={8000} value={value.scope ?? ''} onChange={e => set('scope', e.target.value)} />
          </Field>
          <div className='grid gap-4 sm:grid-cols-2'>
            <Field label='Place or geographical focus' htmlFor='inv-loc'>
              <input id='inv-loc' className={input} maxLength={200} value={value.location ?? ''} onChange={e => set('location', e.target.value)} placeholder='e.g. eThekwini, Eastern Cape' />
            </Field>
            <Field label='Target date' htmlFor='inv-target'>
              <DatePicker id='inv-target' clearable placeholder='No target date' value={value.target_date ?? ''} onChange={v => set('target_date', v)} />
            </Field>
          </div>
          <Field label='Tags'>
            <TagInput value={value.tags ?? []} onChange={t => set('tags', t)} suggestions={tags} />
          </Field>
          {people && onMembers && members && (
            <fieldset>
              <legend className='text-sm font-medium'>Team members</legend>
              <p className='text-muted-foreground mt-0.5 text-xs'>You are added as the lead automatically.</p>
              <ul className='mt-2 grid gap-1.5 sm:grid-cols-2'>
                {people.filter(p => p.id !== meId).map(p => (
                  <li key={p.id}>
                    <label className='flex items-center gap-2 text-sm'>
                      <input type='checkbox' className='accent-[#2a2926]' checked={members.includes(p.id)} onChange={e => onMembers(e.target.checked ? [...members, p.id] : members.filter(m => m !== p.id))} />
                      {p.display_name || p.username || 'Team member'}
                    </label>
                  </li>
                ))}
                {people.filter(p => p.id !== meId).length === 0 && <li className='text-muted-foreground text-xs'>There are no other team accounts yet.</li>}
              </ul>
            </fieldset>
          )}
        </div>
      )}
    </div>
  )
}
