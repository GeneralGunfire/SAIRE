import Image from '@/components/ui/image'

const SRC = {
  dark: '/brand/saire-wordmark-dark.png', // charcoal, for light backgrounds
  light: '/brand/saire-wordmark-light.png' // warm white, for dark backgrounds
}

/** The SAIRE wordmark. Size it with a height class (e.g. `h-6`); width follows the artwork. */
export function Logo({
  tone = 'dark',
  className = 'h-6',
  priority = false
}: {
  tone?: 'dark' | 'light'
  className?: string
  priority?: boolean
}) {
  return (
    <Image
      src={SRC[tone]}
      alt='SAIRE'
      width={900}
      height={185}
      priority={priority}
      className={`w-auto ${className}`}
    />
  )
}
