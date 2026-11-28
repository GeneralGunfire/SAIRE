import { Link, Outlet, useOutletContext, useParams } from 'react-router-dom'

import { useAction, ErrorState, Notice, Select, useConfirm } from '@/components/research/ui'
import { InvestigationTabs } from '@/components/team/investigation-tabs'
import { SetupNotice } from '@/components/team/ui'
import { Loading } from '@/components/ui/loading'
import { isSetupError } from '@/lib/research/db'
import { countsFor, getInvestigation, updateInvestigation, type InvCounts } from '@/lib/research/investigations'
import { INVESTIGATION_STATUSES, isClosed, normaliseStatus, statusLabel, type Investigation } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'

import NotFound from './../NotFound'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type InvCtx = { inv: Investigation; counts: InvCounts | null; reload: () => void; reloadCounts: () => void }
export const useInv = () => useOutletContext<InvCtx>()

/** The investigation's frame: title, status and the workspace tabs. Access is enforced by row-level security. */
export default function InvestigationLayout() {
  const { id = '' } = useParams()
  const valid = UUID.test(id)
  const inv = useAsync(() => (valid ? getInvestigation(id) : Promise.resolve(null)), [id, valid])
  const counts = useAsync(() => (valid ? countsFor(id) : Promise.resolve(null)), [id, valid])
  const status = useAction()
  const confirm = useConfirm()
  useTitle(inv.data ? `${inv.data.title} — SAIRE Team` : 'Investigation — SAIRE Team')

  if (!valid) return <NotFound inApp />
  if (isSetupError(inv.err)) return <SetupNotice />
  if (inv.loading && !inv.data) return <Loading variant='detail' />
  if (inv.error) return <ErrorState message='This investigation could not be loaded.' onRetry={inv.reload} />
  if (!inv.data) return <NotFound inApp /> // it does not exist, or this account cannot see it

  const row = inv.data
  const s = normaliseStatus(row.status)

  async function changeStatus(next: string) {
    if (!next || next === s) return
    if ((next === 'archived' || next === 'completed') && !(await confirm({
      title: next === 'archived' ? 'Archive this investigation?' : 'Mark this investigation completed?',
      body: next === 'archived' ? 'It moves to the Archived list. All its research, notes and Claude history are kept, and you can reopen it at any time.' : 'Completed means the work is finished. It does not mean every claim has been verified. It stays fully accessible.',
      confirmLabel: next === 'archived' ? 'Archive' : 'Mark completed',
    }))) return
    await status.run(async () => {
      await updateInvestigation(row.id, { status: next }, `Changed the status to ${statusLabel(next)}`)
      inv.reload()
    })
  }

  return (
    <>
      <Link to='/team/investigations' className='text-muted-foreground hover:text-foreground text-sm'>
        ← Investigations
      </Link>
      <div className='mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3'>
        <div className='min-w-0'>
          <h1 className='max-w-3xl text-3xl font-semibold tracking-[-0.025em] text-balance sm:text-4xl'>{row.title}</h1>
          {row.research_question && <p className='text-muted-foreground mt-2 max-w-3xl'>{row.research_question}</p>}
        </div>
        <div className='w-44 shrink-0'>
          <label className='text-muted-foreground text-[11px] font-medium tracking-[0.12em] uppercase' htmlFor='inv-status-select'>
            Status
          </label>
          <Select id='inv-status-select' className='mt-1' value={s} onChange={changeStatus} options={INVESTIGATION_STATUSES} disabled={status.pending} />
          {isClosed(s) && <p className='text-muted-foreground mt-1 text-[11px]'>Still open to read and edit.</p>}
        </div>
      </div>
      {status.error && (
        <div className='mt-3'>
          <Notice>{status.error}</Notice>
        </div>
      )}
      <InvestigationTabs id={row.id} counts={counts.data} />
      <div className='mt-8'>
        <Outlet context={{ inv: row, counts: counts.data, reload: inv.reload, reloadCounts: counts.reload } satisfies InvCtx} />
      </div>
    </>
  )
}
