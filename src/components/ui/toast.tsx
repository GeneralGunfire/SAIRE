import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

import { CheckCircle2, Info, X, XCircle } from 'lucide-react'

import { cn } from '@/lib/utils'

type Tone = 'ok' | 'info' | 'error'
type Toast = { id: number; text: string; tone: Tone }
const Ctx = createContext<((text: string, tone?: Tone) => void) | null>(null)

/** Short confirmations ("Saved", "Copied") that fade away by themselves. Errors stay a little longer. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const next = useRef(1)
  const dismiss = useCallback((id: number) => setItems(t => t.filter(x => x.id !== id)), [])
  const toast = useCallback((text: string, tone: Tone = 'ok') => {
    const id = next.current++
    setItems(t => [...t.slice(-3), { id, text, tone }])
    setTimeout(() => dismiss(id), tone === 'error' ? 6000 : 3200)
  }, [dismiss])
  const value = useMemo(() => toast, [toast])
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className='pointer-events-none fixed inset-x-0 bottom-5 z-[95] flex flex-col items-center gap-2 px-4' aria-live='polite'>
        {items.map(t => (
          <div key={t.id} role={t.tone === 'error' ? 'alert' : 'status'} className={cn('ui-rise pointer-events-auto flex max-w-md items-center gap-2.5 rounded-xl border bg-white px-4 py-2.5 text-sm shadow-lg', t.tone === 'error' && 'border-destructive/40')}>
            {t.tone === 'ok' ? <CheckCircle2 className='size-4 shrink-0 text-emerald-700' aria-hidden='true' /> : t.tone === 'error' ? <XCircle className='text-destructive size-4 shrink-0' aria-hidden='true' /> : <Info className='size-4 shrink-0' aria-hidden='true' />}
            <span>{t.text}</span>
            <button type='button' aria-label='Dismiss' className='text-muted-foreground hover:text-foreground -mr-1 ml-1' onClick={() => dismiss(t.id)}><X className='size-3.5' /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

export function useToast() {
  const c = useContext(Ctx)
  return c ?? (() => undefined)
}
