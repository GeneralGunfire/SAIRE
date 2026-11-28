import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'

import { Link } from 'react-router-dom'
import { X } from 'lucide-react'

import { Dialog } from '@/components/ui/dialog'
import { useMe } from '@/lib/auth/auth'
import { personName, teamDirectory } from '@/lib/research/investigations'
import { teamAvatarMap, onAvatarChange } from '@/lib/avatars'
import { cleanTags, type Person } from '@/lib/research/types'
import { cn } from '@/lib/utils'

/* ---------- shared class names ---------- */

export const input = 'border-input bg-white focus-visible:border-foreground h-10 w-full rounded-lg border px-3 text-sm shadow-[0_1px_1px_rgba(31,30,28,0.03)] outline-none transition-[background-color,color,border-color,box-shadow,transform,opacity] placeholder:text-muted-foreground/70 focus-visible:ring-4 focus-visible:ring-black/5 disabled:opacity-60'
export const textarea = 'border-input bg-white focus-visible:border-foreground w-full rounded-lg border px-3 py-2.5 text-sm leading-relaxed shadow-[0_1px_1px_rgba(31,30,28,0.03)] outline-none transition-[background-color,color,border-color,box-shadow,transform,opacity] placeholder:text-muted-foreground/70 focus-visible:ring-4 focus-visible:ring-black/5 disabled:opacity-60'
export const btn = 'bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium shadow-sm transition-[background-color,color,border-color,box-shadow,transform,opacity] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50'
export const btnGhost = 'bg-white hover:bg-muted inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-medium shadow-[0_1px_1px_rgba(31,30,28,0.04)] transition-[background-color,color,border-color,box-shadow,transform,opacity] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50'
export const btnSm = 'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border bg-white px-3 text-xs font-medium transition-[background-color,color,border-color,box-shadow,transform,opacity] hover:bg-muted active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50'
export const btnDanger = 'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-destructive px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50'
export const linkBtn = 'text-muted-foreground hover:text-foreground text-xs underline-offset-4 transition-colors hover:underline'

/* ---------- form fields ---------- */

export function Field({ label, hint, children, htmlFor, className }: { label: string; hint?: string; children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className='text-sm font-medium'>
        {label}
      </label>
      {hint && <p className='text-muted-foreground mt-0.5 text-xs'>{hint}</p>}
      <div className='mt-1.5'>{children}</div>
    </div>
  )
}

export { Select } from '@/components/ui/select'

/** Pill showing a short label. `tone` picks a quiet colour. */
export function Chip({ children, tone = 'plain', className }: { children: ReactNode; tone?: 'plain' | 'dark' | 'amber' | 'red' | 'soft'; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center rounded-full border px-2 text-[11px] font-medium whitespace-nowrap',
        tone === 'dark' && 'bg-primary text-primary-foreground border-transparent',
        tone === 'amber' && 'border-blue-600/40 bg-blue-600/10 text-blue-800',
        tone === 'red' && 'border-destructive/40 bg-destructive/10 text-destructive',
        tone === 'soft' && 'bg-secondary/60 border-transparent',
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Marks material that came from Claude and has not been adopted by a researcher yet. */
export function AiBadge({ reviewed = false }: { reviewed?: boolean }) {
  return <Chip tone={reviewed ? 'soft' : 'amber'}>{reviewed ? 'AI-assisted, reviewed' : 'AI-suggested, not reviewed'}</Chip>
}

export function TagList({ tags, to }: { tags: string[]; to?: (t: string) => string }) {
  if (!tags.length) return null
  return (
    <ul className='flex flex-wrap gap-1'>
      {tags.map(t => (
        <li key={t}>
          {to ? (
            <Link to={to(t)} className='bg-secondary/60 hover:bg-secondary rounded-full px-2 py-0.5 text-[11px] transition-colors'>
              {t}
            </Link>
          ) : (
            <span className='bg-secondary/60 rounded-full px-2 py-0.5 text-[11px]'>{t}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Type a tag and press Enter or comma. Existing tags are offered as suggestions. */
export function TagInput({ value, onChange, suggestions = [], id, placeholder = 'Add a tag and press Enter' }: { value: string[]; onChange: (t: string[]) => void; suggestions?: string[]; id?: string; placeholder?: string }) {
  const [draft, setDraft] = useState('')
  const listId = useId()
  const add = (raw: string) => {
    const next = cleanTags([...value, ...raw.split(',')])
    if (next.length !== value.length) onChange(next)
    setDraft('')
  }
  return (
    <div className='border-input focus-within:border-foreground flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border bg-white px-2 py-1.5'>
      {value.map(t => (
        <span key={t} className='bg-secondary/70 inline-flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-xs'>
          {t}
          <button type='button' onClick={() => onChange(value.filter(x => x !== t))} aria-label={`Remove tag ${t}`} className='hover:bg-background grid size-4 place-items-center rounded-full'>
            <X className='size-3' />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        list={listId}
        onChange={e => (e.target.value.includes(',') ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (draft.trim()) add(draft)
          } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1))
        }}
        onBlur={() => draft.trim() && add(draft)}
        placeholder={value.length ? '' : placeholder}
        className='min-w-28 flex-1 bg-transparent px-1 py-1 text-sm outline-none'
      />
      <datalist id={listId}>
        {suggestions.filter(s => !value.includes(s)).slice(0, 30).map(s => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  )
}

/* ---------- messages and states ---------- */

export function Notice({ tone = 'error', children }: { tone?: 'error' | 'ok' | 'info'; children: ReactNode }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('rounded-lg border px-3 py-2 text-sm', tone === 'error' && 'border-destructive/40 bg-destructive/5 text-destructive', tone === 'ok' && 'border-primary/30 bg-primary/5', tone === 'info' && 'bg-white')}
    >
      {children}
    </p>
  )
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className='mx-auto flex max-w-md flex-col items-center py-14 text-center'>
      <p className='font-medium'>{title}</p>
      {children && <div className='text-muted-foreground mt-1.5 text-sm leading-relaxed'>{children}</div>}
      {action && <div className='mt-5'>{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div role='alert' className='border-destructive/40 text-destructive flex flex-wrap items-center gap-3 rounded-lg border bg-destructive/5 px-4 py-3 text-sm'>
      <span>{message ?? 'This could not be loaded.'}</span>
      {onRetry && (
        <button type='button' onClick={onRetry} className='underline underline-offset-4'>
          Try again
        </button>
      )}
    </div>
  )
}

/* ---------- confirmation for anything destructive ---------- */

type ConfirmOpts = { title: string; body?: ReactNode; confirmLabel?: string }
const ConfirmCtx = createContext<((o: ConfirmOpts) => Promise<boolean>) | null>(null)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>(resolve => setState({ ...o, resolve })), [])
  const close = (v: boolean) => {
    state?.resolve(v)
    setState(null)
  }
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Dialog
        open={!!state}
        onClose={() => close(false)}
        title={state?.title}
        size='sm'
        footer={
          <>
            <button type='button' className={btnGhost} onClick={() => close(false)}>
              Cancel
            </button>
            <button type='button' data-autofocus className={btnDanger} onClick={() => close(true)}>
              {state?.confirmLabel ?? 'Delete'}
            </button>
          </>
        }
      >
        <div className='text-muted-foreground text-sm leading-relaxed'>{state?.body}</div>
      </Dialog>
    </ConfirmCtx.Provider>
  )
}

export function useConfirm() {
  const c = useContext(ConfirmCtx)
  if (!c) throw new Error('useConfirm must be used inside <ConfirmProvider>')
  return c
}

/* ---------- people ---------- */

const TeamCtx = createContext<{ people: Person[]; name: (id: string | null | undefined) => string; avatar: (id: string | null | undefined) => string | null } | null>(null)

/** Loads the team directory once, so any component can turn a user id into a name. */
export function TeamProvider({ children }: { children: ReactNode }) {
  const me = useMe()
  const [people, setPeople] = useState<Person[]>([])
  const [pics, setPics] = useState<Map<string, string>>(new Map())
  const loaded = useRef(false)
  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    teamDirectory().then(setPeople, () => setPeople([]))
    const load = () => void teamAvatarMap().then(setPics, () => null)
    load()
    return onAvatarChange(load)
  }, [])
  const value = useMemo(() => ({ people, name: (id: string | null | undefined) => (id ? personName(people, id, me.id) : 'Unknown'), avatar: (id: string | null | undefined) => (id ? pics.get(id) ?? null : null) }), [people, pics, me.id])
  return <TeamCtx.Provider value={value}>{children}</TeamCtx.Provider>
}

export function useTeam() {
  const c = useContext(TeamCtx)
  if (!c) throw new Error('useTeam must be used inside <TeamProvider>')
  return c
}

/** Run an async action, tracking pending and error state for the button and a message that use it. */
export function useAction() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setPending(true)
    setError(null)
    try {
      return await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.')
      return undefined
    } finally {
      setPending(false)
    }
  }, [])
  return { pending, error, run, clear: () => setError(null) }
}

/**
 * A search box that updates the URL after a short pause WITHOUT remounting, so typing is never interrupted.
 * It follows the URL when that changes from elsewhere (for example "Clear filters").
 */
export function SearchBox({ value, onCommit, label, placeholder, className }: { value: string; onCommit: (v: string) => void; label: string; placeholder?: string; className?: string }) {
  const [text, setText] = useState(value)
  const last = useRef(value)
  useEffect(() => {
    if (value !== last.current) {
      last.current = value
      setText(value)
    }
  }, [value])
  useEffect(() => {
    if (text.trim() === last.current) return
    const t = setTimeout(() => {
      last.current = text.trim()
      onCommit(text.trim())
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])
  return <input aria-label={label} type='search' className={cn(input, className)} value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} />
}
