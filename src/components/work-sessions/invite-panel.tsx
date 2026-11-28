import { useCallback, useEffect, useState } from 'react'

import { currentInvite, newInvite } from '@/lib/work-sessions/api'
import { formatCode, inviteLink } from '@/lib/work-sessions/invite'

const small = 'hover:bg-muted inline-flex h-8 items-center rounded-lg border px-3 text-sm transition-colors'

/** The owner's invitation: a code and a link to send. Codes last 24 hours and can be replaced. */
export function InvitePanel({ sessionId }: { sessionId: string }) {
  const [code, setCode] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)

  const load = useCallback(async () => {
    const r = await currentInvite(sessionId)
    if (!r.ok) return setError(r.error)
    if (r.value) return setCode(r.value.code)
    const made = await newInvite(sessionId) // expired: make a fresh one
    if (made.ok) setCode(made.value)
    else setError(made.error)
  }, [sessionId])

  useEffect(() => {
    void load()
  }, [load])

  async function renew() {
    setError(null)
    const r = await newInvite(sessionId)
    if (r.ok) setCode(r.value)
    else setError(r.error)
  }

  async function copy(what: 'code' | 'link') {
    if (!code) return
    try {
      await navigator.clipboard.writeText(what === 'code' ? formatCode(code) : inviteLink(window.location.origin, code))
      setCopied(what)
      setTimeout(() => setCopied(null), 1800)
    } catch {
      setError('Could not copy. Select the text and copy it by hand.')
    }
  }

  return (
    <div className='rounded-xl border p-5'>
      <h2 className='text-sm font-semibold'>Invite someone</h2>
      <p className='text-muted-foreground mt-1 text-sm'>Send them the code or the link. It works for 24 hours, and only for team accounts.</p>
      {error && (
        <p role='alert' className='text-destructive mt-3 text-sm'>
          {error}
        </p>
      )}
      {code ? (
        <>
          <p className='mt-4 font-mono text-2xl tracking-widest'>{formatCode(code)}</p>
          <p className='text-muted-foreground mt-2 truncate font-mono text-xs'>{inviteLink(window.location.origin, code)}</p>
          <div className='mt-4 flex flex-wrap gap-2'>
            <button type='button' className={small} onClick={() => void copy('code')}>
              {copied === 'code' ? 'Copied' : 'Copy code'}
            </button>
            <button type='button' className={small} onClick={() => void copy('link')}>
              {copied === 'link' ? 'Copied' : 'Copy link'}
            </button>
            <button type='button' className={small} onClick={() => void renew()}>
              New code
            </button>
          </div>
        </>
      ) : (
        !error && <p className='text-muted-foreground mt-4 text-sm'>Getting a code…</p>
      )}
    </div>
  )
}
