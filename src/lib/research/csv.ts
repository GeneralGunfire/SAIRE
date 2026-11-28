/** A small CSV reader for previewing data files: quoted fields, escaped quotes, embedded commas and newlines. */
export function parseCsv(text: string, maxRows = 200, delimiter?: string): { rows: string[][]; truncated: boolean; delimiter: string } {
  const src = text.replace(/^﻿/, '')
  const d = delimiter ?? guessDelimiter(src)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let truncated = false

  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
      continue
    }
    if (c === '"' && field === '') quoted = true
    else if (c === d) {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field)
      field = ''
      if (row.some(f => f !== '')) rows.push(row)
      row = []
      if (rows.length >= maxRows) {
        truncated = i < src.length - 1
        return { rows, truncated, delimiter: d }
      }
    } else field += c
  }
  row.push(field)
  if (row.some(f => f !== '')) rows.push(row)
  return { rows, truncated, delimiter: d }
}

function guessDelimiter(src: string): string {
  const head = src.slice(0, 2000).split('\n')[0] ?? ''
  const counts = [',', ';', '\t', '|'].map(d => [d, head.split(d).length - 1] as const)
  counts.sort((a, b) => b[1] - a[1])
  return counts[0][1] > 0 ? counts[0][0] : ','
}
