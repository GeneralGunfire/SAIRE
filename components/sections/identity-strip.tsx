import { Logo } from '@/components/brand/logo'

/** White band between the closing section and the footer: the wordmark and what SAIRE stands for. */
export function IdentityStrip() {
  return (
    <div className='bg-white text-neutral-900'>
      <div className='mx-auto flex max-w-7xl flex-col items-center gap-5 px-4 py-16 text-center sm:px-6 lg:px-8'>
        <Logo className='h-10 sm:h-14' />
        <p className='text-sm text-neutral-600 sm:text-base'>South African Institute for Research &amp; Examination</p>
      </div>
    </div>
  )
}
