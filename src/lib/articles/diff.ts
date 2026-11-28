export type DiffLine = { kind: 'same' | 'added' | 'removed'; text: string }

/** A paragraph-by-paragraph comparison of two texts (blank lines separate paragraphs). Shows what was added and removed. */
export function diffParagraphs(before: string, after: string): DiffLine[] {
  const a = before.split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
  const b = after.split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
  const n = a.length, m = b.length
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: DiffLine[] = []
  let i = 0, j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ kind: 'same', text: a[i] }); i++; j++ }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ kind: 'removed', text: a[i++] })
    else out.push({ kind: 'added', text: b[j++] })
  }
  while (i < n) out.push({ kind: 'removed', text: a[i++] })
  while (j < m) out.push({ kind: 'added', text: b[j++] })
  return out
}

export const diffSummary = (d: DiffLine[]) => ({ added: d.filter(x => x.kind === 'added').length, removed: d.filter(x => x.kind === 'removed').length })
