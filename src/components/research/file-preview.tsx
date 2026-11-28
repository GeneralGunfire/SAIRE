import { useEffect, useRef, useState } from 'react'

import { parseCsv } from '@/lib/research/csv'
import { errorMessage } from '@/lib/research/db'
import { downloadText, signedUrl } from '@/lib/research/sources'
import type { Source } from '@/lib/research/types'

import { Notice } from './ui'

const MAX_PAGES = 8

/** Previews a stored file where the browser can show it: PDF (drawn with PDF.js), images, CSV and plain text. */
export function FilePreview({ source }: { source: Pick<Source, 'file_path' | 'file_name' | 'file_mime' | 'extracted_text'> }) {
  const { file_path: path, file_name: name = '', file_mime: mime } = source
  if (!path) return null
  const ext = (name ?? '').toLowerCase().split('.').pop() ?? ''
  if (mime === 'application/pdf' || ext === 'pdf') return <PdfPages path={path} />
  if (mime?.startsWith('image/')) return <Img path={path} alt={name ?? 'Image'} />
  if (ext === 'csv' || ext === 'tsv' || mime === 'text/csv') return <CsvTable path={path} />
  if (['txt', 'md', 'markdown', 'json', 'log'].includes(ext) || mime?.startsWith('text/')) return <PlainText path={path} />
  return <Notice tone='info'>A preview is not available for this kind of file. Use “Open file” to view or download the original.</Notice>
}

function useAsyncUrl(path: string) {
  const [state, setState] = useState<{ url?: string; error?: string }>({})
  useEffect(() => {
    let live = true
    signedUrl(path).then(url => live && setState({ url }), e => live && setState({ error: errorMessage(e) }))
    return () => {
      live = false
    }
  }, [path])
  return state
}

function Img({ path, alt }: { path: string; alt: string }) {
  const { url, error } = useAsyncUrl(path)
  if (error) return <Notice>{error}</Notice>
  if (!url) return <p className='text-muted-foreground text-sm'>Loading the image…</p>
  return <img src={url} alt={alt} className='max-h-[32rem] max-w-full rounded-lg border bg-white object-contain' />
}

function PlainText({ path }: { path: string }) {
  const [text, setText] = useState<string | { error: string } | null>(null)
  useEffect(() => {
    let live = true
    downloadText(path).then(t => live && setText(t), e => live && setText({ error: errorMessage(e) }))
    return () => {
      live = false
    }
  }, [path])
  if (text === null) return <p className='text-muted-foreground text-sm'>Loading…</p>
  if (typeof text !== 'string') return <Notice>{text.error}</Notice>
  return <pre className='max-h-96 overflow-auto rounded-lg border bg-white p-4 text-xs leading-relaxed whitespace-pre-wrap'>{text.slice(0, 60000)}{text.length > 60000 ? '\n… (the rest is in the file)' : ''}</pre>
}

function CsvTable({ path }: { path: string }) {
  const [state, setState] = useState<{ rows: string[][]; truncated: boolean } | { error: string } | null>(null)
  useEffect(() => {
    let live = true
    downloadText(path).then(t => live && setState(parseCsv(t, 100)), e => live && setState({ error: errorMessage(e) }))
    return () => {
      live = false
    }
  }, [path])
  if (!state) return <p className='text-muted-foreground text-sm'>Reading the file…</p>
  if ('error' in state) return <Notice>{state.error}</Notice>
  const [head, ...body] = state.rows
  if (!head) return <p className='text-muted-foreground text-sm'>The file has no rows.</p>
  return (
    <div>
      <div className='max-h-96 overflow-auto rounded-lg border bg-white'>
        <table className='w-full text-left text-xs'>
          <thead className='bg-secondary/60 sticky top-0'><tr>{head.map((h, i) => <th key={i} className='px-3 py-2 font-medium whitespace-nowrap'>{h}</th>)}</tr></thead>
          <tbody className='divide-y'>{body.map((r, i) => <tr key={i}>{head.map((_, j) => <td key={j} className='px-3 py-1.5 whitespace-nowrap'>{r[j] ?? ''}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <p className='text-muted-foreground mt-1.5 text-[11px]'>{state.truncated ? 'Showing the first 100 rows.' : `${body.length} rows.`}</p>
    </div>
  )
}

/** Draws the first pages of a PDF onto canvases, so it looks the same on a phone as on a desktop. */
function PdfPages({ path }: { path: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<{ status: 'loading' } | { status: 'ready'; pages: number } | { status: 'error'; message: string }>({ status: 'loading' })

  useEffect(() => {
    let live = true
    const el = host.current
    ;(async () => {
      try {
        const [url, pdfjs, worker] = await Promise.all([signedUrl(path), import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default
        const res = await fetch(url)
        if (!res.ok) throw new Error('The file could not be fetched.')
        const doc = await pdfjs.getDocument({ data: new Uint8Array(await res.arrayBuffer()) }).promise
        if (!live || !el) return
        el.replaceChildren()
        for (let p = 1; p <= Math.min(doc.numPages, MAX_PAGES); p++) {
          const page = await doc.getPage(p)
          const vp = page.getViewport({ scale: 1.4 })
          const canvas = document.createElement('canvas')
          canvas.width = vp.width
          canvas.height = vp.height
          canvas.className = 'mb-3 h-auto w-full max-w-3xl rounded border bg-white'
          canvas.setAttribute('role', 'img')
          canvas.setAttribute('aria-label', `Page ${p} of ${doc.numPages}`)
          el.appendChild(canvas)
          await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise
          if (!live) return
        }
        setState({ status: 'ready', pages: doc.numPages })
      } catch (e) {
        if (live) setState({ status: 'error', message: errorMessage(e) })
      }
    })()
    return () => {
      live = false
    }
  }, [path])

  return (
    <div>
      {state.status === 'loading' && <p className='text-muted-foreground text-sm'>Opening the PDF…</p>}
      {state.status === 'error' && <Notice>{state.message} Use “Open file” to view the original.</Notice>}
      <div ref={host} className='max-h-[40rem] overflow-y-auto' />
      {state.status === 'ready' && state.pages > MAX_PAGES && <p className='text-muted-foreground text-xs'>Showing the first {MAX_PAGES} of {state.pages} pages. Use “Open file” for the rest.</p>}
    </div>
  )
}
