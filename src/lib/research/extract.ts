import { extractPageMeta } from '../../../supabase/functions/_shared/web'

import type { ExtractionStatus, SourceType } from './types'

/**
 * Pulls readable text out of an uploaded file in the browser, so it can be searched and given to Claude.
 * It is honest about what it could not do: a result is always ok, failed or unsupported, never a silent empty.
 */
export type Extraction = { status: ExtractionStatus; text: string | null; note: string | null; suggestedType: SourceType }

export const MAX_FILE_BYTES = 50 * 1024 * 1024
const MAX_TEXT = 1_900_000
const MAX_PDF_PAGES = 600

const ext = (name: string) => name.toLowerCase().split('.').pop() ?? ''

export function suggestType(file: { name: string; type: string }): SourceType {
  const e = ext(file.name)
  if (file.type === 'application/pdf' || e === 'pdf') return 'pdf'
  if (file.type.startsWith('image/')) return 'image'
  if (['csv', 'json', 'tsv'].includes(e) || file.type === 'text/csv') return 'dataset'
  if (['xls', 'xlsx'].includes(e)) return 'spreadsheet'
  if (['doc', 'docx', 'txt', 'md', 'rtf'].includes(e)) return 'document'
  if (['html', 'htm'].includes(e)) return 'web_article'
  return 'other'
}

const cap = (t: string) => (t.length > MAX_TEXT ? t.slice(0, MAX_TEXT) : t)

export async function extractFromFile(file: File): Promise<Extraction> {
  const suggestedType = suggestType(file)
  const e = ext(file.name)
  const fail = (status: ExtractionStatus, note: string): Extraction => ({ status, text: null, note, suggestedType })

  try {
    if (file.type === 'application/pdf' || e === 'pdf') return { ...(await extractPdf(file)), suggestedType }
    if (['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'rtf'].includes(e) || file.type.startsWith('text/') || file.type === 'application/json') {
      const text = (await file.text()).replace(/\u0000/g, '')
      if (!text.trim()) return fail('failed', 'The file is empty.')
      return { status: 'ok', text: cap(text), note: text.length > MAX_TEXT ? 'Very long file: the text was cut after about 1.9 million characters.' : null, suggestedType }
    }
    if (['html', 'htm'].includes(e) || file.type === 'text/html') {
      const html = await file.text()
      const text = extractPageMeta(html, new URL('https://local.invalid/')).text
      return text.trim() ? { status: 'ok', text: cap(text), note: null, suggestedType } : fail('failed', 'No readable text was found in the page.')
    }
    if (file.type.startsWith('image/')) return fail('unsupported', 'Images are stored but no text is read from them (no OCR). Add a description yourself.')
    if (['doc', 'docx'].includes(e)) return fail('unsupported', 'Word files are stored, but their text cannot be read here yet. Save as PDF or paste the text into a research note to make it searchable.')
    if (['xls', 'xlsx'].includes(e)) return fail('unsupported', 'Spreadsheet files are stored, but their cells are not read here yet. Export a sheet as CSV to preview and search it.')
    return fail('unsupported', 'This kind of file is stored, but its contents cannot be read here.')
  } catch (err) {
    return fail('failed', `The text could not be read: ${err instanceof Error ? err.message : 'unknown error'}.`)
  }
}

async function extractPdf(file: File): Promise<Omit<Extraction, 'suggestedType'>> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const pages = Math.min(doc.numPages, MAX_PDF_PAGES)
  let text = ''
  for (let p = 1; p <= pages; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    const line = content.items.map(i => ('str' in i ? i.str : '')).join(' ').replace(/\s+/g, ' ').trim()
    if (line) text += `${line}\n\n`
    if (text.length > MAX_TEXT) break
  }
  await doc.destroy()
  if (!text.trim()) return { status: 'failed', text: null, note: 'No text layer was found in this PDF. It may be a scan; text from scans cannot be read here (no OCR).' }
  const partial = doc.numPages > pages || text.length > MAX_TEXT
  return { status: 'ok', text: cap(text), note: partial ? `Only the first ${pages} of ${doc.numPages} pages were read.` : null }
}
