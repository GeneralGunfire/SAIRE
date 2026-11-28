import { RefreshCw } from 'lucide-react'

/** Refetches the current page's data. `busy` shows the spinner while the reload runs. */
export function RefreshButton({
  onRefresh,
  busy = false,
  label = 'Refresh',
  className = ''
}: {
  onRefresh: () => void
  busy?: boolean
  label?: string
  className?: string
}) {
  return (
    <button
      type='button'
      onClick={onRefresh}
      disabled={busy}
      className={`text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors disabled:opacity-60 ${className}`}
    >
      <RefreshCw className={`size-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden='true' />
      {busy ? 'Refreshing…' : label}
    </button>
  )
}
