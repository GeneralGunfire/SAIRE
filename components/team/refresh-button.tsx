'use client'

import { useTransition } from 'react'

import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'

/** Re-runs the server queries for the current page without a full reload. */
export function RefreshButton({ label = 'Refresh', className = '' }: { label?: string; className?: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      type='button'
      onClick={() => start(() => router.refresh())}
      disabled={pending}
      className={`text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors disabled:opacity-60 ${className}`}
    >
      <RefreshCw className={`size-3.5 ${pending ? 'animate-spin' : ''}`} aria-hidden='true' />
      {pending ? 'Refreshing…' : label}
    </button>
  )
}
