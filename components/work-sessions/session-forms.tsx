'use client'

import { useActionState } from 'react'

import { createWorkSession, joinWorkSession } from '@/lib/work-sessions/actions'
import { btn, inputClass } from './ui'

export function CreateSessionForm({ investigations, preselect = '' }: { investigations: { id: string; title: string }[]; preselect?: string }) {
  const [state, action, pending] = useActionState(createWorkSession, undefined)
  return (
    <form action={action} className="flex flex-col gap-4">
      <div>
        <label htmlFor="ws-title" className="text-sm font-medium">Title</label>
        <input id="ws-title" name="title" required maxLength={200} placeholder="What are you working on?" className={`${inputClass} mt-1.5 h-10`} />
      </div>
      <div>
        <label htmlFor="ws-desc" className="text-sm font-medium">Description <span className="text-muted-foreground font-normal">(optional)</span></label>
        <textarea id="ws-desc" name="description" rows={2} maxLength={2000} className={`${inputClass} mt-1.5 py-2`} />
      </div>
      {investigations.length > 0 && (
        <div>
          <label htmlFor="ws-inv" className="text-sm font-medium">Investigation <span className="text-muted-foreground font-normal">(optional)</span></label>
          <select id="ws-inv" name="investigation" defaultValue={investigations.some(i => i.id === preselect) ? preselect : ''} className={`${inputClass} mt-1.5 h-10`}>
            <option value="">Not linked to an investigation</option>
            {investigations.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}
          </select>
        </div>
      )}
      {state?.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
      <div><button type="submit" disabled={pending} className={btn.primary}>{pending ? 'Creating…' : 'Create session'}</button></div>
    </form>
  )
}

export function JoinSessionForm({ initialCode }: { initialCode: string }) {
  const [state, action, pending] = useActionState(joinWorkSession, undefined)
  return (
    <form action={action} className="flex flex-col gap-4">
      <div>
        <label htmlFor="ws-code" className="text-sm font-medium">Invitation code</label>
        <input
          id="ws-code" name="code" required defaultValue={initialCode} autoFocus={!!initialCode}
          autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXXX-XXXXX"
          className={`${inputClass} mt-1.5 h-10 font-mono tracking-widest uppercase`}
        />
      </div>
      {state?.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
      <div><button type="submit" disabled={pending} className={btn.primary}>{pending ? 'Joining…' : 'Join session'}</button></div>
    </form>
  )
}
