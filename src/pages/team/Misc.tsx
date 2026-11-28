import { useParams } from 'react-router-dom'

import { ModulePlaceholder, PageHeader, Section } from '@/components/team/ui'
import { useMe } from '@/lib/auth/auth'
import { sections } from '@/lib/team/nav'
import { useTitle } from '@/lib/use-title'

import NotFound from '../NotFound'

export function SettingsPage() {
  useTitle('Settings — SAIRE Team')
  const me = useMe()
  return (
    <>
      <PageHeader title='Settings' description='Your team account.' />
      <Section title='Account'>
        <dl className='grid max-w-xl grid-cols-[8rem_1fr] gap-y-3 text-sm'>
          <dt className='text-muted-foreground'>Username</dt>
          <dd>{me.username ?? '—'}</dd>
          <dt className='text-muted-foreground'>Account type</dt>
          <dd>Team</dd>
        </dl>
        <p className='text-muted-foreground mt-6 max-w-md text-sm'>
          Team accounts are created by an administrator. To change your password, ask an administrator.
        </p>
      </Section>
    </>
  )
}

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
