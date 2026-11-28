'use client'

import { useEffect, useRef } from 'react'

/** A native <dialog>: focus is trapped, Escape closes it, and it is announced properly by screen readers. */
export function Dialog({
  open,
  onClose,
  title,
  children,
  wide
}: {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={e => e.target === ref.current && onClose()}
      aria-label={title}
      className={`bg-background text-foreground m-auto w-[calc(100%-2rem)] rounded-2xl border p-0 shadow-lg backdrop:bg-black/40 ${wide ? 'max-w-3xl' : 'max-w-md'}`}
    >
      {open && (
        <div className="p-6">
          <h2 className="text-xl font-bold tracking-tight">{title}</h2>
          <div className="mt-4">{children}</div>
        </div>
      )}
    </dialog>
  )
}

export const btn = {
  primary:
    'bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-9 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors disabled:opacity-50',
  outline:
    'bg-card hover:bg-muted inline-flex h-9 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors disabled:opacity-50',
  danger:
    'bg-destructive hover:bg-destructive/90 inline-flex h-9 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium text-white transition-colors disabled:opacity-50',
  icon: 'hover:bg-muted grid size-9 place-items-center rounded-lg transition-colors disabled:opacity-40 disabled:hover:bg-transparent'
}

export const inputClass =
  'border-input focus-visible:border-foreground w-full rounded-lg border bg-white px-3 text-sm outline-none transition-colors'
