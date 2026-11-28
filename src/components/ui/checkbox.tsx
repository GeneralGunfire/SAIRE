import { Check } from 'lucide-react'

import { cn } from '@/lib/utils'

/**
 * Custom checkbox. The real input stays in the page (keyboard, screen readers, form posts) but is visually hidden;
 * the box you see reacts to it. Works inside a plain <form>, so it needs no client state.
 */
export function Checkbox({
  name,
  value = 'on',
  defaultChecked,
  disabled,
  children,
  className
}: {
  name: string
  value?: string
  defaultChecked?: boolean
  disabled?: boolean
  children?: React.ReactNode
  className?: string
}) {
  return (
    <label
      className={cn(
        'group inline-flex items-center gap-2.5 text-sm',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
        className
      )}
    >
      <input type='checkbox' name={name} value={value} defaultChecked={defaultChecked} disabled={disabled} className='peer sr-only' />
      <span
        aria-hidden='true'
        className={cn(
          'border-input text-primary-foreground grid size-[18px] shrink-0 place-items-center rounded-[5px] border bg-white transition-colors',
          'group-hover:border-muted-foreground peer-checked:border-primary peer-checked:bg-primary',
          'peer-focus-visible:outline-ring peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2',
          '[&>svg]:scale-50 [&>svg]:opacity-0 [&>svg]:transition peer-checked:[&>svg]:scale-100 peer-checked:[&>svg]:opacity-100'
        )}
      >
        <Check className='size-3.5' strokeWidth={3} />
      </span>
      {children && <span className='min-w-0 flex-1 leading-[18px] font-medium select-none'>{children}</span>}
    </label>
  )
}
