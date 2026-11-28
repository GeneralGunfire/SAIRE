import { Areas } from '@/components/landing/areas'
import { SiteFooter } from '@/components/landing/footer'
import { Method } from '@/components/landing/method'
import { Research } from '@/components/landing/research'
import HeroSection01 from '@/components/ui/hero-section-01'
import { useTitle } from '@/lib/use-title'

export default function Landing() {
  useTitle('SAIRE — South African Institute for Research & Examination')
  return (
    <>
      <HeroSection01>
        <Areas />
        <Research />
        <Method />
      </HeroSection01>
      <SiteFooter />
    </>
  )
}
