import { useParams } from 'react-router-dom'

import { ModulePlaceholder, PageHeader } from '@/components/team/ui'
import { sections } from '@/lib/team/nav'
import { useTitle } from '@/lib/use-title'

import NotFound from '../NotFound'

// Top-level modules that are scaffolded but not built yet: /team/repository, /data, /analysis, /studio.
export function SectionPage() {
  const { section = '' } = useParams()
  const s = sections[section]
  useTitle(`${s?.title ?? 'Not found'} — SAIRE Team`)
  if (!s) return <NotFound inApp />
  return (
    <>
      <PageHeader title={s.title} description={s.description} />
      <ModulePlaceholder will={s.will} />
    </>
  )
}
