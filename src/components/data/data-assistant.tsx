import { useEffect, useRef, useState } from 'react'

import { Sparkles } from 'lucide-react'

import { AiBadge, btn, btnSm, Notice, textarea } from '@/components/research/ui'
import { dataChat, type DataCalculation, type DataReply } from '@/lib/research/ai'
import { cn } from '@/lib/utils'

import { ResultTable } from './analysis-builder'
import type { AnalysisSpec, ColumnInfo } from '../../../supabase/functions/_shared/data-engine'

type Turn = { role: 'user' | 'assistant'; content: string; reply?: DataReply }

const prompts = (cols: ColumnInfo[]): string[] => {
  const num = cols.find(c => c.type === 'number')?.name
  const date = cols.find(c => c.type === 'date')?.name
  const cat = cols.find(c => c.type === 'text')?.name
  return [
    'Describe this dataset: what it contains, its quality, and its limits.',
    'What problems with the data should I fix before analysing it?',
    ...(num && cat ? [`Which ${cat} has the highest total ${num}, and how much of the whole is that?`] : []),
    ...(num && date ? [`How has ${num} changed over time? Say what the data does and does not show.`] : []),
    'What questions could this data answer, and which could it not?',
  ]
}

const speak = (s: { kind: string; [k: string]: unknown }) => {
  const g = (k: string) => (s[k] === undefined ? '' : String(s[k]))
  switch (s.kind) {
    case 'aggregate': return `Group by ${(s.groupBy as unknown[]).map(x => (typeof x === 'string' ? x : (x as { col: string }).col)).join(', ') || 'nothing'}; ${(s.measures as { fn: string; col?: string }[]).map(m => `${m.fn}${m.col ? ` of ${m.col}` : ''}`).join(', ')}`
    case 'frequency': return `How often each value of ${g('column')} appears`
    case 'distribution': return `Distribution of ${g('column')}`
    case 'crosstab': return `${g('rowColumn')} against ${g('columnColumn')}`
    case 'trend': return `Trend of ${g('valueCol') || 'rows'} over ${g('dateCol')}`
    case 'compare': return `${g('a')} compared with ${g('b')} (${g('groupCol')})`
    case 'correlation': return `Relationship between ${g('x')} and ${g('y')}`
    default: return `Summary${s.column ? ` of ${g('column')}` : ''}`
  }
}

/** Claude, asked about one dataset. It can only state numbers it has calculated, and every calculation is shown here for you to check. */
export function DataAssistant({ datasetId, columns, onOpenCalculation, ready }: { datasetId: string; columns: ColumnInfo[]; onOpenCalculation: (spec: AnalysisSpec) => void; ready: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [turns, pending])

  const ask = async (text: string) => {
    const q = text.trim()
    if (!q || pending) return
    const next: Turn[] = [...turns, { role: 'user', content: q }]
    setTurns(next); setDraft(''); setError(null); setPending(true)
    try {
      const reply = await dataChat(datasetId, next.map(t => ({ role: t.role, content: t.content })))
      setTurns([...next, { role: 'assistant', content: reply.content, reply }])
    } catch (e) {
      setError(e instanceof Error ? e : new Error('The assistant ran into a problem.'))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className='space-y-4'>
      <p className='text-muted-foreground max-w-2xl text-sm'>Claude reads the column profile and a few sample rows, and runs real calculations on the data when it needs a figure. It cannot change the dataset. Check each calculation it cites, and treat what it says as a lead to verify.</p>
      {!ready && <Notice tone='info'>The data is still loading.</Notice>}

      {turns.length === 0 && (
        <div className='flex flex-wrap gap-2'>
          {prompts(columns).map(p => <button key={p} type='button' disabled={!ready || pending} onClick={() => void ask(p)} className='hover:bg-muted rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50'>{p}</button>)}
        </div>
      )}

      <ul className='space-y-5'>
        {turns.map((t, i) => (
          <li key={i} className={cn(t.role === 'user' && 'bg-secondary/50 ml-auto max-w-2xl rounded-xl px-4 py-3')}>
            {t.role === 'user' ? <p className='text-sm whitespace-pre-line'>{t.content}</p> : <Answer turn={t} onOpen={onOpenCalculation} />}
          </li>
        ))}
        {pending && <li className='text-muted-foreground flex items-center gap-2 text-sm'><Sparkles className='size-4 animate-pulse' aria-hidden='true' /> Claude is calculating…</li>}
      </ul>
      {error && <Notice>{error.message}</Notice>}
      <div ref={end} />

      <form onSubmit={e => { e.preventDefault(); void ask(draft) }} className='space-y-2'>
        <textarea aria-label='Ask Claude about this dataset' rows={3} className={textarea} value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void ask(draft) } }} placeholder='Ask about this data. For example: which group has the most missing values?' disabled={!ready} />
        <div className='flex items-center justify-between gap-3'>
          <span className='text-muted-foreground text-xs'>Ctrl+Enter to send</span>
          <button type='submit' className={btn} disabled={!ready || pending || !draft.trim()}><Sparkles className='size-4' aria-hidden='true' /> Ask Claude</button>
        </div>
      </form>
    </div>
  )
}

function Answer({ turn, onOpen }: { turn: Turn; onOpen: (s: AnalysisSpec) => void }) {
  const r = turn.reply
  const [open, setOpen] = useState<string | null>(null)
  const calcs = r?.calculations ?? []
  return (
    <div className='space-y-3'>
      <div className='flex items-center gap-2'><AiBadge /></div>
      <div className='max-w-3xl text-sm leading-relaxed whitespace-pre-line'>{turn.content}</div>
      {r && r.unknownCitations.length > 0 && <Notice>The answer refers to {r.unknownCitations.map(c => `[${c}]`).join(', ')}, which was not a calculation that was run. Do not rely on those figures.</Notice>}
      {r && r.untracedFigures.length > 0 && (
        <Notice tone='info'>These figures are not in any calculation or in the column profile, so check them before using them: {r.untracedFigures.join(', ')}.</Notice>
      )}
      {r && r.stepsFailedAt !== null && <Notice tone='info'>One of the dataset’s saved changes (step {r.stepsFailedAt + 1}) does not apply, so Claude worked on the data up to that step.</Notice>}
      {calcs.length > 0 && (
        <div className='space-y-2'>
          <p className='text-muted-foreground text-[11px] font-medium tracking-[0.14em] uppercase'>Calculations run ({calcs.length})</p>
          <ul className='space-y-2'>
            {calcs.map(c => <CalcRow key={c.id} c={c} open={open === c.id} cited={r!.citedCalculations.includes(c.id)} toggle={() => setOpen(open === c.id ? null : c.id)} onOpen={() => onOpen(c.spec as AnalysisSpec)} />)}
          </ul>
        </div>
      )}
    </div>
  )
}

function CalcRow({ c, open, cited, toggle, onOpen }: { c: DataCalculation; open: boolean; cited: boolean; toggle: () => void; onOpen: () => void }) {
  return (
    <li className='rounded-lg border bg-white'>
      <div className='flex flex-wrap items-center justify-between gap-2 px-3 py-2'>
        <button type='button' aria-expanded={open} onClick={toggle} className='min-w-0 text-left text-sm'>
          <span className='bg-primary text-primary-foreground mr-2 rounded px-1.5 py-0.5 text-[11px] font-medium'>{c.id}</span>
          {speak(c.spec)}{!cited && <span className='text-muted-foreground'> (not cited in the answer)</span>}
        </button>
        <button type='button' className={btnSm} onClick={onOpen}>Open in Analyse</button>
      </div>
      {open && (
        <div className='space-y-2 border-t p-3'>
          {c.warnings.map((w, i) => <p key={i} className='text-sm text-blue-800'>⚠ {w}</p>)}
          {c.notes.map((n, i) => <p key={i} className='text-muted-foreground text-xs'>{n}</p>)}
          <ResultTable result={{ columns: c.columns as ColumnInfo[], rows: c.rows }} />
        </div>
      )}
    </li>
  )
}
