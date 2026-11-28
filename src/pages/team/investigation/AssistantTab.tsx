import { useLocation } from 'react-router-dom'

import { Assistant } from '@/components/research/assistant'
import { ErrorState } from '@/components/research/ui'
import { Loading } from '@/components/ui/loading'
import { listInvestigationSources } from '@/lib/research/sources'
import { useAsync } from '@/lib/use-async'

import { useInv } from '../Investigation'

/** Claude, working with this investigation's own material. */
export default function AssistantTab() {
  const { inv, reload, reloadCounts } = useInv()
  const state = useLocation().state as { prompt?: string } | null
  const sources = useAsync(async () => (await listInvestigationSources(inv.id)).map(r => r.source), [inv.id])

  if (sources.loading && !sources.data) return <Loading rows={3} />
  if (sources.error || !sources.data) return <ErrorState message='The investigation’s sources could not be loaded.' onRetry={sources.reload} />

  return (
    <Assistant
      investigationId={inv.id}
      sources={sources.data}
      initialPrompt={state?.prompt}
      heading='Claude, in this investigation'
      onChanged={() => {
        reload()
        reloadCounts()
        sources.reload()
      }}
    />
  )
}
