import { useRef, useState } from 'react'

import { Avatar } from '@/components/ui/avatar'
import { removeAvatar, uploadAvatar, useMyAvatar } from '@/lib/avatars'

/** Change or remove your own profile picture. Pictures are cropped square and shrunk in the browser before upload. */
export function AvatarEditor({ userId, name, buttonClass, quietClass, textClass = 'text-sm' }: { userId: string; name: string; buttonClass: string; quietClass: string; textClass?: string }) {
  const url = useMyAvatar(userId)
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true); setMsg(null)
    try { await fn(); setMsg({ ok: true, text: done }) } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'That did not work.' }) } finally { setBusy(false) }
  }
  return (
    <div className='flex flex-wrap items-center gap-4'>
      <Avatar name={name || '?'} id={userId} size={72} src={url} />
      <div className='space-y-2'>
        <div className='flex flex-wrap gap-2'>
          <button type='button' className={buttonClass} disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Working…' : url ? 'Change picture' : 'Add a picture'}</button>
          {url && <button type='button' className={quietClass} disabled={busy} onClick={() => void run(() => removeAvatar(userId), 'Picture removed.')}>Remove</button>}
        </div>
        <p className={`${textClass} opacity-70`}>PNG, JPEG or WebP. It is cropped to a square.</p>
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={`${textClass} font-medium ${msg.ok ? '' : 'text-red-600'}`}>{msg.text}</p>}
      </div>
      <input ref={input} type='file' accept='image/png,image/jpeg,image/webp,image/gif' className='sr-only' aria-label='Choose a profile picture' onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(() => uploadAvatar(userId, f), 'Picture saved.') }} />
    </div>
  )
}
