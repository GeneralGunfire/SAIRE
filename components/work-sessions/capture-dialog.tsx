'use client'

import { useEffect, useMemo, useState } from 'react'

import { Copy, Download, Save } from 'lucide-react'

import { copyImageToClipboard, downloadBlob, type CapturedImage } from '@/lib/work-sessions/capture'
import { btn, Dialog, inputClass } from './ui'

/** Preview of a capture, where you name it and then save it to the session, download it or copy it. */
export function CaptureDialog({
  image, defaultTitle, onClose, onSave
}: {
  image: CapturedImage | null
  defaultTitle: string
  onClose: () => void
  onSave: (image: CapturedImage, title: string) => Promise<string | null>
}) {
  const [title, setTitle] = useState(defaultTitle)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null)

  const url = useMemo(() => (image ? URL.createObjectURL(image.blob) : null), [image])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  if (!image) return <Dialog open={false} onClose={onClose} title="Capture">{null}</Dialog>

  const save = async () => {
    setBusy(true)
    const problem = await onSave(image, title.trim() || defaultTitle)
    setBusy(false)
    if (problem) setNote({ text: problem, error: true })
    else onClose()
  }

  const copy = async () => {
    const ok = await copyImageToClipboard(image.blob)
    setNote(ok ? { text: 'Copied to the clipboard.' } : { text: 'Your browser would not allow copying the image. Use Download instead.', error: true })
  }

  return (
    <Dialog open onClose={onClose} title="Capture preview" wide>
      {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
      {url && <img src={url} alt="Capture preview" className="bg-muted max-h-[50dvh] w-full rounded-md border object-contain" />}
      <p className="text-muted-foreground mt-2 text-xs">{image.width} × {image.height} px. Contains only the shared screen and the annotations.</p>

      <label htmlFor="capture-title" className="mt-4 block text-sm font-medium">Name</label>
      <input id="capture-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={200} className={`${inputClass} mt-1.5 h-10`} />

      {note && <p role="status" className={`mt-3 text-sm ${note.error ? 'text-destructive' : 'text-muted-foreground'}`}>{note.text}</p>}

      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={busy} className={btn.primary}><Save className="size-4" />{busy ? 'Saving…' : 'Save to session'}</button>
        <button type="button" onClick={() => downloadBlob(image.blob, `${title.trim() || defaultTitle}.png`)} className={btn.outline}><Download className="size-4" />Download</button>
        <button type="button" onClick={copy} className={btn.outline}><Copy className="size-4" />Copy</button>
        <button type="button" onClick={onClose} className={`${btn.outline} ml-auto`}>Discard</button>
      </div>
    </Dialog>
  )
}
