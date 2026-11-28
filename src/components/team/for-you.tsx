import { Link } from 'react-router-dom'
import { ArrowRight, BarChart3, CalendarClock, FileText, FolderSearch, NotebookPen, PenLine, Search } from 'lucide-react'

import { Chip } from '@/components/research/ui'
import { listArticles } from '@/lib/articles/api'
import { statusLabel } from '@/lib/articles/workflow'
import { useMe } from '@/lib/auth/auth'
import { listNotes } from '@/lib/notes/api'
import { supabase } from '@/lib/research/db'
import { fmtDate } from '@/lib/research/types'
import { isEditor } from '@/lib/team/roles'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'

type Recent = { kind: string; id: string; title: string; href: string }
const KINDS: Record<string, { table: string; col: string; href: (id: string) => string; Icon: typeof FileText }> = {
  note: { table: 'investigation_notes', col: 'title', href: id => `/team/analysis/${id}`, Icon: NotebookPen },
  dataset: { table: 'datasets', col: 'title', href: id => `/team/data/${id}`, Icon: BarChart3 },
  analysis: { table: 'analyses', col: 'title', href: id => `/team/data/analyses/${id}`, Icon: BarChart3 },
  article: { table: 'articles', col: 'title', href: id => `/team/studio/${id}`, Icon: PenLine },
  investigation: { table: 'investigations', col: 'title', href: id => `/team/investigations/${id}`, Icon: Search },
  source: { table: 'sources', col: 'title', href: id => `/team/repository/${id}`, Icon: FolderSearch },
}

async function recents(): Promise<Recent[]> {
  const r = await supabase.from('recent_items').select('kind, item_id').order('opened_at', { ascending: false }).limit(8)
  if (r.error || !r.data?.length) return []
  const out: Recent[] = []
  for (const kind of Object.keys(KINDS)) {
    const ids = r.data.filter(x => x.kind === kind).map(x => x.item_id)
    if (!ids.length) continue
    const k = KINDS[kind]
    const rows = await supabase.from(k.table).select(`id, ${k.col}`).in('id', ids)
    for (const row of (rows.data ?? []) as unknown as Record<string, string>[]) out.push({ kind, id: row.id, title: row[k.col] || 'Untitled', href: k.href(row.id) })
  }
  const order = r.data.map(x => x.item_id)
  return out.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)).slice(0, 5)
}

const dayDiff = (iso: string) => Math.round((new Date(`${iso}T12:00:00Z`).getTime() - Date.now()) / 86_400_000)

function Card({ title, icon: Icon, children, to, toLabel }: { title: string; icon: typeof FileText; children: React.ReactNode; to?: string; toLabel?: string }) {
  return (
    <section className='flex flex-col p-5' aria-label={title}>
      <div className='mb-3 flex items-center justify-between'>
        <h2 className='flex items-center gap-2 text-sm font-semibold'><span className='bg-secondary/70 grid size-7 place-items-center rounded-lg'><Icon className='size-3.5' aria-hidden='true' /></span>{title}</h2>
        {to && <Link to={to} className='text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs'>{toLabel ?? 'All'} <ArrowRight className='size-3' aria-hidden='true' /></Link>}
      </div>
      {children}
    </section>
  )
}

/** What needs this person today: notes given to them, articles waiting for their review, their own drafts, and where they left off. */
export function ForYou() {
  const me = useMe()
  const tasks = useAsync(() => listNotes({ assignee: me.id }), [me.id])
  const review = useAsync(() => (isEditor(me.role) ? listArticles({ status: 'review' }) : Promise.resolve([])), [me.id, me.role])
  const mine = useAsync(() => listArticles({ mine: me.id, sort: 'updated' }), [me.id])
  const rec = useAsync(recents, [])

  const waiting = (review.data ?? []).filter(a => a.created_by !== me.id)
  const drafts = (mine.data ?? []).filter(a => ['idea', 'outline', 'drafting', 'revision'].includes(a.status)).slice(0, 3)
  const t = (tasks.data ?? []).filter(n => !n.done).sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')).slice(0, 4)
  const empty = 'text-muted-foreground text-sm'

  return (
    <div className='bg-card mt-6 grid divide-y overflow-hidden rounded-2xl border lg:grid-cols-3 lg:divide-x lg:divide-y-0' aria-label='For you'>
      <Card title='Given to you' icon={CalendarClock} to='/team/analysis?show=assigned' toLabel='All'>
        {t.length === 0 ? <p className={empty}>Nothing is waiting on you. Notes given to you as tasks show up here.</p> : (
          <ul className='space-y-2.5'>
            {t.map(n => {
              const d = n.due_date ? dayDiff(n.due_date) : null
              return (
                <li key={n.id} className='flex items-start justify-between gap-3 text-sm'>
                  <Link to={`/team/analysis/${n.id}`} className='min-w-0 truncate hover:underline'>{n.title || n.body.slice(0, 60) || 'Untitled note'}</Link>
                  {n.due_date && <span className={cn('shrink-0 text-xs', d !== null && d < 0 ? 'text-destructive font-medium' : d !== null && d <= 2 ? 'font-medium text-blue-700' : 'text-muted-foreground')}>{d !== null && d < 0 ? 'Overdue' : fmtDate(n.due_date)}</span>}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card title={isEditor(me.role) && waiting.length > 0 ? 'Waiting for your review' : 'Your drafts'} icon={PenLine} to='/team/studio' toLabel='Studio'>
        {isEditor(me.role) && waiting.length > 0 ? (
          <ul className='space-y-2.5'>{waiting.slice(0, 4).map(a => <li key={a.id} className='text-sm'><Link to={`/team/studio/${a.id}`} className='hover:underline'>{a.title || 'Untitled article'}</Link></li>)}</ul>
        ) : drafts.length > 0 ? (
          <ul className='space-y-2.5'>{drafts.map(a => <li key={a.id} className='flex items-start justify-between gap-3 text-sm'><Link to={`/team/studio/${a.id}`} className='min-w-0 truncate hover:underline'>{a.title || 'Untitled article'}</Link><Chip tone={a.status === 'revision' ? 'amber' : 'soft'}>{statusLabel(a.status)}</Chip></li>)}</ul>
        ) : <p className={empty}>{isEditor(me.role) ? 'No article is waiting for you.' : 'No drafts in progress.'} <Link to='/team/studio/new' className='underline underline-offset-4'>Start an article</Link></p>}
      </Card>

      <Card title='Pick up where you left off' icon={FileText}>
        {(rec.data ?? []).length === 0 ? <p className={empty}>Things you open appear here, so you can get back to them in one click.</p> : (
          <ul className='space-y-2.5'>
            {(rec.data ?? []).map(r => {
              const Icon = KINDS[r.kind].Icon
              return <li key={`${r.kind}${r.id}`} className='flex items-center gap-2.5 text-sm'><Icon className='text-muted-foreground size-3.5 shrink-0' aria-hidden='true' /><Link to={r.href} className='min-w-0 truncate hover:underline'>{r.title}</Link><span className='text-muted-foreground ml-auto text-[11px] capitalize'>{r.kind}</span></li>
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
