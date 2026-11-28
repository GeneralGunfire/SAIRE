import { forwardRef, useState } from 'react'

import { Eye, EyeOff } from 'lucide-react'

import { cn } from '@/lib/utils'

/** Shared look for sign-in inputs: tall, rounded, softly outlined. */
export const fieldClass =
  'border-input hover:border-muted-foreground/60 focus-visible:border-foreground aria-[invalid=true]:border-destructive placeholder:text-muted-foreground/60 h-12 w-full rounded-2xl border bg-white px-4 text-sm outline-none transition-colors disabled:opacity-60'

/** Label + control + inline error, wired together for screen readers. */
export function Field({
  id,
  label,
  error,
  aside,
  children
}: {
  id: string
  label: string
  error?: string | null
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className='flex flex-col gap-2'>
      <div className='flex items-center justify-between'>
        <label htmlFor={id} className='text-muted-foreground text-sm'>
          {label}
        </label>
        {aside}
      </div>
      {children}
      {error && (
        <p id={`${id}-error`} role='alert' className='text-destructive text-sm'>
          {error}
        </p>
      )}
    </div>
  )
}

export function FormMessage({ tone, children }: { tone: 'error' | 'info'; children: React.ReactNode }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-2xl border px-4 py-3 text-sm',
        tone === 'error' ? 'border-destructive/40 text-destructive bg-destructive/5' : 'text-muted-foreground bg-white'
      )}
    >
      {children}
    </p>
  )
}

/** Password field with a show/hide eye on the right. Uncontrolled, so it works in a server-action form. */
export const PasswordInput = forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(function PasswordInput({ className, ...props }, ref) {
  const [show, setShow] = useState(false)
  return (
    <div className='relative'>
      <input ref={ref} {...props} type={show ? 'text' : 'password'} className={cn(fieldClass, 'pr-12', className)} />
      <button
        type='button'
        onClick={() => setShow(s => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        className='text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute top-1/2 right-3 grid size-8 -translate-y-1/2 place-items-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none'
      >
        {show ? <EyeOff className='size-[18px]' /> : <Eye className='size-[18px]' />}
      </button>
    </div>
  )
})

export function Spinner() {
  return (
    <span
      className='border-primary-foreground/30 border-t-primary-foreground size-4 animate-spin rounded-full border-2'
      aria-hidden='true'
    />
  )
}
