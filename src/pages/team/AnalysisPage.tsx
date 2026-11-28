import { useEffect, useMemo } from 'react'

import { Link, useNavigate, useParams } from 'react-router-dom'

import { AnalysisBuilder } from '@/components/data/analysis-builder'
import { ErrorState, Notice, useAction, useConfirm, useTeam } from '@/components/research/ui'
import { NotesAbout } from '@/components/notes/notes-about'
import { Loading } from '@/components/ui/loading'
import { useMe } from '@/lib/auth/auth'
import { deleteAnalysis, getAnalysis, getDataset, linkDataset, loadWorking, markOpened, updateAnalysis } from '@/lib/data/api'
import { getInvestigation } from '@/lib/research/investigations'
import { fmtDate } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'
import { analyse } from '../../../supabase/functions/_shared/data-engine'

/** A saved analysis: its settings re-run on the dataset as it is now, with a clear warning if the result has changed since it was saved. */
export default function AnalysisPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const me = useMe()
  const team = useTeam()
  const confirm = useConfirm()
  const act = useAction()
  const a = useAsync(() => getAnalysis(id), [id])
  const ds = useAsync(() => (a.data ? getDataset(a.data.dataset_id) : Promise.resolve(null)), [a.data?.dataset_id])
  const inv = useAsync(() => (a.data?.investigation_id ? getInvestigation(a.data.investigation_id) : Promise.resolve(null)), [a.data?.investigation_id])
  const stepsKey = JSON.stringify(ds.data?.steps ?? [])
  const work = useAsync(() => (ds.data ? loadWorking(ds.data) : Promise.resolve(null)), [ds.data?.id, stepsKey])
  useTitle(`${a.data?.title ?? 'Analysis'} — SAIRE Team`)
  useEffect(() => { if (id) void markOpened('analysis', id) }, [id])

  const stale = useMemo(() => {
    if (!a.data?.snapshot || !work.data) return null
    const reasons: string[] = []
    if (JSON.stringify(a.data.steps_at_save) !== JSON.stringify(ds.data?.steps ?? [])) reasons.push('the dataset’s changes were edited')
    if (a.data.snapshot.datasetRows !== work.data.table.rows.length) reasons.push(`the dataset now has ${work.data.table.rows.length.toLocaleString('en-ZA')} rows, not ${a.data.snapshot.datasetRows.toLocaleString('en-ZA')}`)
    try {
      const now = analyse(work.data.table, a.data.config.spec)
      if (JSON.stringify(now.rows.slice(0, 500)) !== JSON.stringify(a.data.snapshot.rows)) reasons.push('the result is different when run again')
    } catch {
      reasons.push('the analysis can no longer be run on the data (a column it uses may have been removed or renamed)')
    }
    return reasons.length ? reasons : null
  }, [a.data, ds.data?.steps, work.data])

  if (a.loading && !a.data) return <div data-wide><Loading rows={5} /></div>
  if (a.error) return <div data-wide><ErrorState message='This analysis could not be loaded.' onRetry={a.reload} /></div>
  if (!a.data) return <div data-wide><h1 className='text-2xl font-bold'>Analysis not found</h1><p className='text-muted-foreground mt-2'><Link to='/team/data?view=analyses' className='underline underline-offset-4'>Back to saved analyses</Link></p></div>
  const an = a.data
  const mine = an.created_by === me.id

  return (
    <div data-wide>
      <p className='text-muted-foreground text-sm'><Link to='/team/data?view=analyses' className='hover:text-foreground underline-offset-4 hover:underline'>Saved analyses</Link> /</p>
      <h1 className='mt-1 text-3xl font-bold tracking-[-0.025em] sm:text-4xl'>{an.title}</h1>
      <p className='text-muted-foreground mt-2 text-sm'>
        From {ds.data ? <Link to={`/team/data/${ds.data.id}`} className='underline underline-offset-4'>{ds.data.title}</Link> : 'a dataset'}
        {inv.data && <> · For <Link to={`/team/investigations/${inv.data.id}/data`} className='underline underline-offset-4'>{inv.data.title}</Link></>}
        {' '}· Saved by {team.name(an.created_by)}, last changed {fmtDate(an.updated_at)}
      </p>

      {stale && <div className='mt-4 max-w-3xl'><Notice tone='info'>This saved result may be out of date: {stale.join('; ')}. The figures below are calculated from the data as it is now. Save the analysis again to keep them.</Notice></div>}
      {act.error && <div className='mt-4 max-w-3xl'><Notice>{act.error}</Notice></div>}

      <div className='mt-8 max-w-5xl'>
        {work.loading && !work.data ? <Loading rows={4} /> : work.error || !work.data ? <ErrorState message={work.err instanceof Error ? work.err.message : 'The data could not be loaded.'} onRetry={work.reload} /> : (
          <AnalysisBuilder
            key={an.updated_at}
            table={work.data.table}
            initial={an.config}
            saved={an}
            onSave={async out => {
              if (!mine) throw new Error('Only the person who saved this analysis can change it.')
              await updateAnalysis(an.id, {
                title: out.title, investigation_id: out.investigation_id, interpretation: out.interpretation || undefined, notes: out.notes || undefined, config: out.config, steps_at_save: ds.data?.steps ?? [],
                snapshot: { columns: out.result.columns, rows: out.result.rows.slice(0, 500), rowCount: out.result.rows.length, savedAt: new Date().toISOString(), datasetRows: work.data!.table.rows.length },
              })
              if (out.investigation_id && ds.data) await linkDataset(out.investigation_id, ds.data.id, me.id)
              a.reload()
            }}
            extraActions={mine && (
              <button type='button' className='text-destructive text-sm underline underline-offset-4' onClick={async () => {
                if (!(await confirm({ title: `Delete “${an.title}”?`, body: 'The analysis is removed. The dataset is not affected.', confirmLabel: 'Delete analysis' }))) return
                await act.run(async () => { await deleteAnalysis(an.id); navigate('/team/data?view=analyses') })
              }}>Delete</button>
            )}
          />
        )}
      </div>
      <div className='mt-10 max-w-md border-t pt-5'><NotesAbout kind='analysis' id={an.id} label={an.title} investigationId={an.investigation_id} heading='Notes about this analysis' /></div>
      {!mine && <p className='text-muted-foreground mt-4 text-xs'>You can look at this analysis and open its dataset. Only {team.name(an.created_by)} can change it.</p>}
    </div>
  )
}
