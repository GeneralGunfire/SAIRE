import { Link, useSearchParams } from 'react-router-dom'

import { Empty, PageHeader, SetupNotice, StatusBadge } from '@/components/team/ui'
import { Loading } from '@/components/ui/loading'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { STATUSES, formatDate, listInvestigations } from '@/lib/team/queries'

export default function InvestigationsPage() {
  useTitle('Investigations — SAIRE Team')
  const [params, setParams] = useSearchParams()
  const q = (params.get('q') ?? '').trim()
  const status = (STATUSES as readonly string[]).includes(params.get('status') ?? '') ? (params.get('status') as string) : ''
  const filtering = !!q || !!status

  const { data, loading, error, reload } = useAsync(() => listInvestigations({ q: q || undefined, status: status || undefined }), [q, status])

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const next: Record<string, string> = {}
    const nq = String(f.get('q') ?? '').trim()
    const ns = String(f.get('status') ?? '')
    if (nq) next.q = nq
    if (ns) next.status = ns
    setParams(next)
  }

  return (
    <>
      <PageHeader
        title='Investigations'
        description='Each investigation is a workspace for the sources, evidence, data and writing behind one question.'
        action={{ href: '/team/investigations/new', label: 'New investigation' }}
      />

      <form key={`${q}|${status}`} onSubmit={onSubmit} role='search' className='mt-10 flex flex-wrap gap-3'>
        <label className='sr-only' htmlFor='q'>
          Search investigations
        </label>
        <input
          id='q'
          name='q'
          defaultValue={q}
          placeholder='Search by title'
          className='border-input focus-visible:border-foreground h-10 min-w-0 flex-1 rounded-lg border bg-white px-4 text-sm outline-none sm:max-w-xs'
        />
        <label className='sr-only' htmlFor='status'>
          Status
        </label>
        <select
          id='status'
          name='status'
          defaultValue={status}
          className='border-input focus-visible:border-foreground h-10 rounded-lg border bg-white px-3 text-sm outline-none'
        >
          <option value=''>All statuses</option>
          {STATUSES.map(s => (
            <option key={s} value={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
        <button type='submit' className='hover:bg-muted h-10 rounded-lg border px-4 text-sm font-medium transition-colors'>
          Search
        </button>
        {filtering && (
          <Link to='/team/investigations' className='text-muted-foreground hover:text-foreground inline-flex h-10 items-center text-sm'>
            Clear
          </Link>
        )}
      </form>

      <div className='mt-8'>
        {loading && !data ? (
          <Loading rows={5} />
        ) : error || data?.failed ? (
          <Empty title='Could not load investigations.'>
            Something went wrong reading the database.{' '}
            <button type='button' onClick={reload} className='text-foreground underline underline-offset-4'>
              Try again
            </button>
          </Empty>
        ) : data?.setupNeeded ? (
          <SetupNotice />
        ) : !data || data.rows.length === 0 ? (
          filtering ? (
            <Empty title='No investigations match.'>Try a different search or clear the filter.</Empty>
          ) : (
            <Empty title='No investigations yet.'>Create the first one to open its workspace.</Empty>
          )
        ) : (
          <ul className='divide-y border-y'>
            {data.rows.map(r => (
              <li key={r.id}>
                <Link
                  to={`/team/investigations/${r.id}`}
                  className='hover:bg-muted/50 -mx-2 flex items-center justify-between gap-4 rounded-md px-2 py-4 transition-colors'
                >
                  <span className='min-w-0'>
                    <span className='block truncate text-lg font-semibold tracking-tight'>{r.title}</span>
                    {r.summary && <span className='text-muted-foreground mt-0.5 line-clamp-1 block text-sm'>{r.summary}</span>}
                  </span>
                  <span className='flex shrink-0 items-center gap-4'>
                    <span className='text-muted-foreground text-xs max-sm:hidden'>{formatDate(r.updated_at)}</span>
                    <StatusBadge status={r.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
