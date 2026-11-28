import { useEffect, useId, useMemo, useRef, useState } from 'react'

import { Check, ChevronDown, Search } from 'lucide-react'

import { cn } from '@/lib/utils'

import { Popover } from './popover'

export type SelectOption<T extends string = string> = { value: T; label: string; hint?: string; disabled?: boolean }

const SEARCH_FROM = 12 // lists longer than this get a search box

/**
 * A select box: a button that opens a list (adapted from the Forged/Margin select). Arrow keys, Home/End, Enter/Space,
 * Escape and type-ahead all work, the list flips above when there is no room below, long lists can be searched, and it is
 * never clipped by a dialog. With a `placeholder`, the first row clears the choice (value '').
 */
export function Select<T extends string>({ value, onChange, options, placeholder, id, disabled, className, 'aria-label': ariaLabel }: {
  value: T | ''
  onChange: (v: T | '') => void
  options: readonly SelectOption<T>[]
  placeholder?: string
  id?: string
  disabled?: boolean
  className?: string
  'aria-label'?: string
}) {
  const btn = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const find = useRef<HTMLInputElement>(null)
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [q, setQ] = useState('')
  const typed = useRef({ s: '', t: 0 })

  const all = useMemo<SelectOption<T | ''>[]>(() => (placeholder !== undefined ? [{ value: '', label: placeholder }, ...options] : [...options]), [options, placeholder])
  const searchable = all.length > SEARCH_FROM
  const shown = useMemo(() => (q.trim() ? all.filter(o => o.value !== '' && o.label.toLowerCase().includes(q.trim().toLowerCase())) : all), [all, q])
  const enabled = useMemo(() => shown.map((o, i) => (o.disabled ? -1 : i)).filter(i => i >= 0), [shown])
  const selectedAll = all.findIndex(o => o.value === value)
  const current = value !== '' ? all[selectedAll] : null

  const show = (to?: number) => {
    if (disabled || !all.length) return
    setQ('')
    const sel = shown.findIndex(o => o.value === value)
    setActive(to ?? (sel >= 0 ? sel : (enabled[0] ?? 0)))
    setOpen(true)
  }
  const close = () => setOpen(false)
  const pick = (i: number) => { const o = shown[i]; if (!o || o.disabled) return; onChange(o.value); close(); btn.current?.focus() }
  const move = (d: number) => { const at = enabled.indexOf(active); setActive(enabled[Math.min(enabled.length - 1, Math.max(0, (at < 0 ? 0 : at) + d))] ?? 0) }

  useEffect(() => { if (open) list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }) }, [open, active])
  useEffect(() => { if (open && searchable) requestAnimationFrame(() => find.current?.focus()) }, [open, searchable])
  useEffect(() => { setActive(enabled[0] ?? 0) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps

  function jump(ch: string) {
    const now = Date.now()
    const t = typed.current
    t.s = now - t.t > 700 ? ch.toLowerCase() : t.s + ch.toLowerCase()
    t.t = now
    const hit = enabled.find(i => shown[i].label.toLowerCase().startsWith(t.s))
    if (hit !== undefined) setActive(hit)
  }

  const nav = (e: React.KeyboardEvent, typing: boolean) => {
    const k = e.key
    if (k === 'ArrowDown') { e.preventDefault(); move(1) }
    else if (k === 'ArrowUp') { e.preventDefault(); move(-1) }
    else if (k === 'Home' && !typing) { e.preventDefault(); setActive(enabled[0] ?? 0) }
    else if (k === 'End' && !typing) { e.preventDefault(); setActive(enabled[enabled.length - 1] ?? 0) }
    else if (k === 'PageDown') { e.preventDefault(); move(5) }
    else if (k === 'PageUp') { e.preventDefault(); move(-5) }
    else if (k === 'Enter' || (k === ' ' && !typing)) { e.preventDefault(); pick(active) }
    else if (!typing && k.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); jump(k) }
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (disabled || e.key === 'Tab') return
    if (!open) {
      const k = e.key
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ') { e.preventDefault(); show() }
      else if (k === 'Home') { e.preventDefault(); show(enabled[0]) }
      else if (k === 'End') { e.preventDefault(); show(enabled[enabled.length - 1]) }
      else if (k.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); show(); jump(k) }
      return
    }
    nav(e, false)
  }

  return (
    <>
      <button
        ref={btn}
        id={id}
        type='button'
        role='combobox'
        aria-haspopup='listbox'
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-label={ariaLabel}
        data-value={value}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={onKey}
        className={cn(
          'border-input flex h-10 w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 text-left text-sm transition-colors',
          'hover:border-muted-foreground/60 focus-visible:outline-ring focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50',
          open && 'border-foreground',
          className,
        )}
      >
        <span className={cn('min-w-0 flex-1 truncate', !current && 'text-muted-foreground')}>{current ? current.label : (placeholder ?? 'Select…')}</span>
        <ChevronDown aria-hidden='true' className={cn('text-muted-foreground size-4 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      <Popover anchor={btn} open={open} onClose={close} matchWidth keepFocus={!searchable} className='min-w-48 p-1'>
        {searchable && (
          <div className='bg-card sticky top-0 z-10 -mx-1 -mt-1 mb-1 border-b p-1.5'>
            <div className='relative'>
              <Search aria-hidden='true' className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2' />
              <input ref={find} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => nav(e, true)} aria-label='Search the list' placeholder='Search…' className='border-input h-8 w-full rounded-md border bg-white pr-2 pl-8 text-sm outline-none focus-visible:border-foreground' />
            </div>
          </div>
        )}
        <ul ref={list} id={listId} role='listbox' aria-label={ariaLabel} className='space-y-0.5'>
          {shown.map((o, i) => {
            const on = o.value === value && !(o.value === '' && value === '' && false)
            return (
              <li
                key={`${o.value}-${i}`}
                id={`${listId}-${i}`}
                role='option'
                aria-selected={on}
                aria-disabled={o.disabled || undefined}
                data-active={i === active}
                data-value={o.value}
                onMouseMove={() => { if (!o.disabled && active !== i) setActive(i) }}
                onClick={() => pick(i)}
                className={cn('text-foreground flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm', i === active && 'bg-foreground/[0.07]', on && 'font-medium', o.disabled && 'cursor-not-allowed opacity-40', o.value === '' && 'text-foreground/80')}
              >
                <span className='min-w-0 flex-1 truncate'>{o.label}</span>
                {o.hint ? <span className='text-muted-foreground shrink-0 text-xs'>{o.hint}</span> : null}
                <Check aria-hidden='true' className={cn('text-foreground size-4 shrink-0', on ? 'opacity-100' : 'opacity-0')} />
              </li>
            )
          })}
          {shown.length === 0 ? <li className='text-muted-foreground px-2.5 py-2 text-sm'>Nothing matches “{q}”</li> : null}
        </ul>
      </Popover>
    </>
  )
}
