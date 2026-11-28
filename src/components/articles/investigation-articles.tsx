import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'

import { Chip } from '@/components/research/ui'
import { listArticles } from '@/lib/articles/api'
import { statusLabel } from '@/lib/articles/workflow'
import { fmtDate } from '@/lib/research/types'
import { useAsync } from '@/lib/use-async'

/** The articles written from this investigation, with a shortcut to start one. */
export function InvestigationArticles({ investigationId }: { investigationId: string }) {
  const list = useAsync(() => listArticles({ investigationId }), [investigationId])
  return (
    <section aria-label='Articles from this investigation' className='mb-8 rounded-xl border bg-white p-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div>
          <h2 className='text-sm font-semibold'>Articles</h2>
          <p className='text-muted-foreground text-xs'>Finished writing is done in Article Studio, where it is reviewed and every claim is checked.</p>
        </div>
        <Link to={`/team/studio/new?investigation=${investigationId}`} className='bg-primary text-primary-foreground hover:bg-primary/85 inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium'><Plus className='size-4' aria-hidden='true' /> Start an article</Link>
      </div>
      {(list.data ?? []).length > 0 && (
        <ul className='mt-3 divide-y'>
          {(list.data ?? []).map(a => (
            <li key={a.id} className='flex flex-wrap items-center justify-between gap-2 py-2 text-sm'>
              <Link to={`/team/studio/${a.id}`} className='hover:underline'>{a.title || 'Untitled article'}</Link>
              <span className='text-muted-foreground flex items-center gap-2 text-xs'><Chip tone='soft'>{statusLabel(a.status)}</Chip>{fmtDate(a.updated_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
