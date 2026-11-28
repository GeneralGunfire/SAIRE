import { useEffect, useRef, useState } from 'react'

import { Check, Link2, Mail, Share2 } from 'lucide-react'

import { cn } from '@/lib/utils'

/** Share a public page. Links go straight to the other service; nothing about the reader is sent anywhere by SAIRE. */
export function ShareMenu({ title, path, text, className }: { title: string; path: string; text?: string | null; className?: string }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const url = `${window.location.origin}${path}`
  const canNative = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [open])

  const copy = async () => {
    try { await navigator.clipboard.writeText(url) } catch {
      const t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove()
    }
    setCopied(true); window.setTimeout(() => setCopied(false), 2000)
  }
  const enc = encodeURIComponent
  const items: { label: string; href: string }[] = [
    { label: 'WhatsApp', href: `https://wa.me/?text=${enc(`${title} ${url}`)}` },
    { label: 'X', href: `https://twitter.com/intent/tweet?text=${enc(title)}&url=${enc(url)}` },
    { label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}` },
    { label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
  ]
  const item = 'hover:bg-r-surface flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm'

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button type='button' aria-expanded={open} aria-haspopup='menu' onClick={() => setOpen(v => !v)} className='border-r-line hover:bg-r-surface inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium'>
        <Share2 className='size-4' aria-hidden='true' /> Share
      </button>
      {open && (
        <div role='menu' aria-label='Share' className='bg-r-bg border-r-line text-r-fg absolute top-full left-0 z-30 mt-2 w-56 rounded-xl border p-1.5 shadow-xl'>
          {canNative && <button type='button' role='menuitem' className={item} onClick={() => { void navigator.share({ title, text: text ?? undefined, url }).catch(() => null); setOpen(false) }}><Share2 className='size-4' aria-hidden='true' /> Share with an app…</button>}
          <button type='button' role='menuitem' className={item} onClick={() => void copy()}>{copied ? <Check className='size-4' aria-hidden='true' /> : <Link2 className='size-4' aria-hidden='true' />}{copied ? 'Link copied' : 'Copy link'}</button>
          <a role='menuitem' className={item} href={`mailto:?subject=${enc(title)}&body=${enc(`${title}\n${url}`)}`}><Mail className='size-4' aria-hidden='true' /> Email</a>
          {items.map(i => <a key={i.label} role='menuitem' className={item} href={i.href} target='_blank' rel='noopener noreferrer'><span className='size-4' aria-hidden='true' />{i.label}</a>)}
        </div>
      )}
    </div>
  )
}
