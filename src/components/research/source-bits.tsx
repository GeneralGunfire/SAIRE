import { useEffect, useState } from 'react'

import { ExternalLink, FileText } from 'lucide-react'

import { Dialog } from '@/components/ui/dialog'
import { errorMessage } from '@/lib/research/db'
import { signedUrl } from '@/lib/research/sources'
import { sourceTypeLabel, verificationLabel, VERIFICATION, type SourceRow } from '@/lib/research/types'

import { btn, btnGhost, btnSm, Chip } from './ui'

export const sourceMeta = (s: Pick<SourceRow, 'source_type' | 'publisher' | 'author' | 'published_at'>) =>
  [sourceTypeLabel(s.source_type), s.publisher, s.author, s.published_at?.slice(0, 4)].filter(Boolean).join(' · ')

/** The status of the SOURCE. The hint says what it does and does not mean. */
export function VerificationChip({ status }: { status: string }) {
  const hint = VERIFICATION.find(v => v.value === status)?.hint
  return (
    <span title={hint}>
      <Chip tone={status === 'verified' ? 'dark' : status === 'questionable' ? 'red' : status === 'unreviewed' ? 'amber' : 'plain'}>{verificationLabel(status)}</Chip>
    </span>
  )
}

/** Opens the original: the web address, or the stored file through a short-lived private link. */
export function OpenOriginal({ source, className }: { source: Pick<SourceRow, 'url' | 'file_path' | 'file_name'>; className?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!source.url && !source.file_path) return null
  return (
    <span className='inline-flex items-center gap-2'>
      {source.url && (
        <a href={source.url} target='_blank' rel='noreferrer noopener' className={className ?? btnSm}>
          <ExternalLink className='size-3.5' aria-hidden='true' /> Open web page
        </a>
      )}
      {source.file_path && (
        <button
          type='button'
          className={className ?? btnSm}
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              window.open(await signedUrl(source.file_path!), '_blank', 'noopener')
            } catch (e) {
              setError(errorMessage(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          <FileText className='size-3.5' aria-hidden='true' /> {busy ? 'Opening…' : 'Open file'}
        </button>
      )}
      {error && <span role='alert' className='text-destructive text-xs'>{error}</span>}
    </span>
  )
}

/** Tick which of a short list of sources apply. Used to link sources to questions, findings and drafts. */
export function LinkSourcesDialog({
  open,
  onClose,
  onSave,
  title,
  items,
  selected,
  empty = 'This investigation has no sources yet. Add some on the Sources tab first.',
}: {
  open: boolean
  onClose: () => void
  onSave: (ids: string[]) => Promise<void>
  title: string
  items: { id: string; title: string; sub?: string }[]
  selected: string[]
  empty?: string
}) {
  const [chosen, setChosen] = useState<string[]>(selected)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setChosen(selected)
      setError(null)
    }
  }, [open, selected])
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <button type='button' className={btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button
            type='button'
            className={btn}
            disabled={pending}
            onClick={async () => {
              setPending(true)
              try {
                await onSave(chosen)
                onClose()
              } catch (e) {
                setError(errorMessage(e))
              } finally {
                setPending(false)
              }
            }}
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      {items.length === 0 ? (
        <p className='text-muted-foreground text-sm'>{empty}</p>
      ) : (
        <ul className='divide-y'>
          {items.map(s => (
            <li key={s.id}>
              <label className='hover:bg-muted/50 -mx-2 flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2.5'>
                <input type='checkbox' className='mt-1 size-4 accent-[#2a2926]' checked={chosen.includes(s.id)} onChange={() => setChosen(c => (c.includes(s.id) ? c.filter(x => x !== s.id) : [...c, s.id]))} />
                <span className='min-w-0 flex-1'>
                  <span className='block text-sm font-medium'>{s.title}</span>
                  {s.sub && <span className='text-muted-foreground block text-xs'>{s.sub}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {error && <p role='alert' className='text-destructive mt-3 text-sm'>{error}</p>}
    </Dialog>
  )
}
