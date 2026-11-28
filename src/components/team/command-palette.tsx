import { useEffect, useMemo, useRef, useState } from 'react'

import { useNavigate } from 'react-router-dom'
import { CornerDownLeft, FileUp, NotebookPen, PenLine, Plus, Search, type LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'
import { listInvestigations } from '@/lib/team/queries'
import { teamNav } from '@/lib/team/nav'
import { listArticles } from '@/lib/articles/api'
import { listDatasets } from '@/lib/data/api'
import { listNotes } from '@/lib/notes/api'
import { listSources } from '@/lib/research/sources'

type Item = { id: string; label: string; hint: string; href: string; icon: LucideIcon | null }

const PAGES: Item[] = [
  { id: 'new-note', label: 'New note', hint: 'Action', href: '/team/analysis/new', icon: NotebookPen },
  { id: 'new-article', label: 'New article', hint: 'Action', href: '/team/studio/new', icon: PenLine },
  { id: 'import', label: 'Import data', hint: 'Action', href: '/team/data', icon: FileUp },
  { id: 'new', label: 'New investigation', hint: 'Action', href: '/team/investigations/new', icon: Plus },
  ...teamNav.flatMap(g => g.items.map(i => ({ id: i.href, label: i.label, hint: g.title, href: i.href, icon: i.icon }))),
]

/** Jump to any page or investigation from the keyboard. Opens with Ctrl+K or ⌘K. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const [investigations, setInvestigations] = useState<Item[]>([])
  const [found, setFound] = useState<Item[]>([])

  // Load investigations each time the palette opens, so new ones appear without a reload.
  useEffect(() => {
    if (!open) return
    setQuery('')
    setCursor(0)
    inputRef.current?.focus()
    let live = true
    void listInvestigations({ limit: 50 }).then(r => {
      if (live) setInvestigations(r.rows.map(i => ({ id: i.id, label: i.title, hint: 'Investigation', href: `/team/investigations/${i.id}`, icon: null })))
    })
    return () => {
      live = false
    }
  }, [open])

  // Search the work itself (notes, articles, datasets, sources) once two letters are typed.
  useEffect(() => {
    const q = query.trim()
    if (!open || q.length < 2) { setFound([]); return }
    let live = true
    const t = setTimeout(() => {
      void Promise.all([
        listNotes({ q }).then(r => r.slice(0, 4).map(n => ({ id: `n${n.id}`, label: n.title || n.body.slice(0, 60) || 'Untitled note', hint: 'Note', href: `/team/analysis/${n.id}`, icon: null }))).catch(() => []),
        listArticles({ q }).then(r => r.slice(0, 4).map(a => ({ id: `a${a.id}`, label: a.title || 'Untitled article', hint: 'Article', href: `/team/studio/${a.id}`, icon: null }))).catch(() => []),
        listDatasets({ q, archived: false }).then(r => r.slice(0, 4).map(d => ({ id: `d${d.id}`, label: d.title, hint: 'Dataset', href: `/team/data/${d.id}`, icon: null }))).catch(() => []),
        listSources({ q }).then(r => r.slice(0, 4).map(x => ({ id: `s${x.id}`, label: x.title, hint: 'Source', href: `/team/repository/${x.id}`, icon: null }))).catch(() => []),
      ]).then(g => live && setFound(g.flat() as Item[]))
    }, 220)
    return () => { live = false; clearTimeout(t) }
  }, [query, open])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const all = [...PAGES, ...investigations]
    return [...(q ? all.filter(i => i.label.toLowerCase().includes(q)) : all), ...found].slice(0, 14)
  }, [query, investigations, found])

  if (!open) return null

  const go = (item: Item | undefined) => {
    if (!item) return
    onClose()
    navigate(item.href)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursor(c => Math.min(c + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursor(c => Math.max(c - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      go(results[cursor])
    } else if (e.key === 'Escape') {
      onClose()
    }
  }

  return (
    <div className='fixed inset-0 z-[70] grid place-items-start justify-items-center bg-black/30 px-4 pt-[14vh]' onMouseDown={onClose}>
      <div
        role='dialog'
        aria-modal='true'
        aria-label='Search the workspace'
        onMouseDown={e => e.stopPropagation()}
        onKeyDown={onKeyDown}
        className='nf-fade bg-card w-full max-w-lg overflow-hidden rounded-2xl border shadow-xl'
      >
        <div className='flex items-center gap-3 border-b px-4'>
          <Search className='text-muted-foreground size-4 shrink-0' aria-hidden='true' />
          <input
            ref={inputRef}
            value={query}
            onChange={e => {
              setQuery(e.target.value)
              setCursor(0)
            }}
            role='combobox'
            aria-expanded='true'
            aria-controls='palette-list'
            aria-activedescendant={results[cursor] ? `palette-${cursor}` : undefined}
            placeholder='Search pages, notes, articles, data and sources'
            className='h-12 w-full bg-transparent text-sm outline-none'
          />
          <kbd className='text-muted-foreground rounded border px-1.5 py-0.5 font-mono text-[10px]'>Esc</kbd>
        </div>
        <ul id='palette-list' role='listbox' className='max-h-80 overflow-y-auto p-2'>
          {results.length === 0 && <li className='text-muted-foreground px-3 py-6 text-center text-sm'>Nothing matches “{query}”.</li>}
          {results.map((r, i) => (
            <li
              key={r.id}
              id={`palette-${i}`}
              role='option'
              aria-selected={i === cursor}
              onMouseMove={() => setCursor(i)}
              onClick={() => go(r)}
              className={cn('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm', i === cursor && 'bg-muted')}
            >
              {r.icon ? <r.icon className='text-muted-foreground size-4 shrink-0' aria-hidden='true' /> : <span className='bg-foreground/70 size-1.5 shrink-0 rounded-full' aria-hidden='true' />}
              <span className='min-w-0 flex-1 truncate'>{r.label}</span>
              <span className='text-muted-foreground text-xs'>{r.hint}</span>
              {i === cursor && <CornerDownLeft className='text-muted-foreground size-3.5' aria-hidden='true' />}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
