'use client'

import { useState } from 'react'

import { Check, Copy, RefreshCw } from 'lucide-react'

import { createClient } from '@/lib/supabase/client'
import { btn, Dialog } from './ui'

export type Invite = { code: string; expires_at: string }

const pretty = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`

/** The owner's invitation: a short code and a link. It expires, and a new one revokes the old. */
export function InviteDialog({
  open, onClose, sessionId, invite, onInvite
}: {
  open: boolean
  onClose: () => void
  sessionId: string
  invite: Invite | null
  onInvite: (i: Invite) => void
}) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const link = invite && typeof window !== 'undefined' ? `${window.location.origin}/team/work-sessions?code=${invite.code}` : ''

  const copy = async (what: 'code' | 'link') => {
    const text = what === 'code' ? pretty(invite!.code) : link
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      setTimeout(() => setCopied(null), 1800)
    } catch {
      setError('Your browser would not allow copying. Select the text and copy it by hand.')
    }
  }

  const regenerate = async () => {
    setBusy(true)
    setError(null)
    const supabase = createClient()
    const { error: e } = await supabase.rpc('regenerate_invite', { p_session: sessionId })
    if (e) {
      setError('Could not create a new invitation.')
    } else {
      const { data } = await supabase.rpc('current_invite', { p_session: sessionId })
      if (data) onInvite(data as Invite)
    }
    setBusy(false)
  }

  return (
    <Dialog open={open} onClose={onClose} title="Invite someone">
      {invite ? (
        <>
          <p className="text-muted-foreground text-sm">
            Another team member can join with this code or link. It expires {new Date(invite.expires_at).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })},
            and stops working when the session ends.
          </p>
          <div className="mt-4 flex items-center gap-2">
            <output aria-label="Invitation code" className="bg-muted flex-1 rounded-lg px-4 py-3 text-center font-mono text-xl tracking-[0.2em]">{pretty(invite.code)}</output>
            <button type="button" onClick={() => copy('code')} className={btn.outline}>
              {copied === 'code' ? <Check className="size-4" /> : <Copy className="size-4" />}Code
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input readOnly value={link} aria-label="Invitation link" onFocus={e => e.currentTarget.select()} className="border-input h-9 min-w-0 flex-1 rounded-lg border bg-white px-3 text-xs" />
            <button type="button" onClick={() => copy('link')} className={btn.outline}>
              {copied === 'link' ? <Check className="size-4" /> : <Copy className="size-4" />}Link
            </button>
          </div>
        </>
      ) : (
        <p className="text-muted-foreground text-sm">There is no active invitation. Create one to let someone join.</p>
      )}
      {error && <p role="alert" className="text-destructive mt-3 text-sm">{error}</p>}
      <div className="mt-5 flex justify-between gap-2">
        <button type="button" onClick={regenerate} disabled={busy} className={btn.outline}><RefreshCw className="size-4" />{invite ? 'New code (revokes this one)' : 'Create invitation'}</button>
        <button type="button" onClick={onClose} className={btn.primary}>Done</button>
      </div>
    </Dialog>
  )
}
