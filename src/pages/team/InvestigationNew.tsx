import { NewInvestigationForm } from '@/components/team/new-investigation-form'
import { PageHeader } from '@/components/team/ui'
import { useTitle } from '@/lib/use-title'

export default function InvestigationNewPage() {
  useTitle('New investigation — SAIRE Team')
  return (
    <>
      <PageHeader title='New investigation' description='Start with a title. You can add detail later.' />
      <NewInvestigationForm />
    </>
  )
}
