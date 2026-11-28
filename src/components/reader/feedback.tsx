import { useEffect, useId, useRef, useState } from 'react'

import { Check, X } from 'lucide-react'

import { btnLine, btnSolid, inputCls } from '@/components/reader/bits'
import { useScrollLock } from '@/lib/use-scroll-lock'
import { FEEDBACK_KINDS, sendFeedback, type FeedbackKind } from '@/lib/reader/api'

/** A reader's message to the research team: a correction, a doubt about a fact, a question or a suggestion. It goes to the
 *  editors' inbox in the team workspace. Readers get no public comment thread (nothing here needs moderating). */
export function FeedbackDialog({ open, onClose, slug, title, initialKind = 'correction' }: { open: boolean; onClose: () => void; slug: string | null; title?: string; initialKind?: FeedbackKind }) {
  const id = useId()
  const [kind, setKind] = useState<FeedbackKind>(initialKind)
  const [message, setMessage] = useState('')
  const [contact, setContact] = useState('')
  const [hp, setHp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const first = useRef<HTMLSelectElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useScrollLock(open)

  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null
    setKind(initialKind); setSent(false); setError(null)
    const t = window.setTimeout(() => first.current?.focus({ preventScroll: true }), 30)
    return () => { window.clearTimeout(t); before?.focus?.({ preventScroll: true }) }
  }, [open, initialKind])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await sendFeedback({ slug, kind, message, contact, hp }); setSent(true); setMessage(''); setContact('') } catch (x) { setError(x instanceof Error ? x.message : 'Your message could not be sent.') } finally { setBusy(false) }
  }
  const hint = FEEDBACK_KINDS.find(k => k.value === kind)?.hint

  return (
    <div className='fixed inset-0 z-50 grid place-items-end bg-black/50 p-0 sm:place-items-center sm:p-4' onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={panel} role='dialog' aria-modal='true' aria-labelledby={`${id}-t`} onKeyDown={e => { if (e.key !== 'Tab') return; const f = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]):not([tabindex="-1"]),select,textarea,a[href]') ?? []); if (!f.length) return; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus() } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus() } }} className='bg-r-bg text-r-fg max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl p-6 shadow-2xl sm:rounded-2xl'>
        <div className='flex items-start justify-between gap-4'>
          <div><h2 id={`${id}-t`} className='text-xl font-semibold tracking-tight'>{sent ? 'Thank you' : 'Tell the research team'}</h2>{title && !sent && <p className='text-r-muted mt-1 text-sm'>About: {title}</p>}</div>
          <button type='button' aria-label='Close' onClick={onClose} className='hover:bg-r-surface grid size-9 shrink-0 place-items-center rounded-md'><X className='size-4' /></button>
        </div>
        {sent ? (
          <div className='mt-5'>
            <p className='flex items-start gap-3 leading-relaxed'><Check className='text-r-accent mt-1 size-5 shrink-0' aria-hidden='true' /> Your message has reached SAIRE’s editors. Corrections that are confirmed are noted on the piece itself. We do not reply to every message, and your message is not shown publicly.</p>
            <button type='button' className={`${btnSolid} mt-6`} onClick={onClose}>Close</button>
          </div>
        ) : (
          <form onSubmit={submit} className='mt-5 space-y-4' noValidate>
            <div>
              <label htmlFor={`${id}-k`} className='mb-1.5 block text-sm font-medium'>What is this about?</label>
              <select ref={first} id={`${id}-k`} value={kind} onChange={e => setKind(e.target.value as FeedbackKind)} className={inputCls}>{FEEDBACK_KINDS.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}</select>
              {hint && <p className='text-r-muted mt-1.5 text-xs'>{hint}</p>}
            </div>
            <div>
              <label htmlFor={`${id}-m`} className='mb-1.5 block text-sm font-medium'>Your message</label>
              <textarea id={`${id}-m`} rows={5} maxLength={2000} required value={message} onChange={e => setMessage(e.target.value)} aria-describedby={`${id}-mh`} aria-invalid={!!error} className='border-r-line bg-r-bg w-full rounded-lg border px-3.5 py-3 text-[0.95rem] leading-relaxed' placeholder={kind === 'correction' || kind === 'factual_concern' ? 'Quote the sentence and say what you believe is wrong, and how you know.' : ''} />
              <p id={`${id}-mh`} className='text-r-muted mt-1 text-xs'>{message.length}/2000. If you are pointing to a source, include its address.</p>
            </div>
            <div>
              <label htmlFor={`${id}-c`} className='mb-1.5 block text-sm font-medium'>Your email <span className='text-r-muted font-normal'>(optional)</span></label>
              <input id={`${id}-c`} type='email' autoComplete='email' value={contact} onChange={e => setContact(e.target.value)} className={inputCls} />
              <p className='text-r-muted mt-1 text-xs'>Only give this if you want the team to be able to reach you. It is seen by editors only.</p>
            </div>
            <div aria-hidden='true' className='absolute -left-[9999px]'><label>Leave this empty<input tabIndex={-1} autoComplete='off' value={hp} onChange={e => setHp(e.target.value)} /></label></div>
            {error && <p role='alert' className='text-sm font-medium text-red-600'>{error}</p>}
            <div className='flex flex-wrap justify-end gap-2 pt-1'>
              <button type='button' className={btnLine} onClick={onClose}>Cancel</button>
              <button type='submit' className={btnSolid} disabled={busy || message.trim().length < 10}>{busy ? 'Sending…' : 'Send'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
