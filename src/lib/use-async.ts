import { useCallback, useEffect, useRef, useState } from 'react'

export type Async<T> = { data: T | null; loading: boolean; error: boolean; err: unknown; reload: () => void }

/**
 * Runs an async loader on mount and whenever `deps` change. `reload()` refetches without clearing the data,
 * so the page does not flash empty. A thrown error sets `error` (and keeps the thrown value in `err`, so a page can
 * tell a "database not set up" error from an ordinary failure).
 */
export function useAsync<T>(load: () => Promise<T>, deps: readonly unknown[]): Async<T> {
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: boolean; err: unknown }>({ data: null, loading: true, error: false, err: null })
  const [tick, setTick] = useState(0)
  const run = useRef(0)

  useEffect(() => {
    const id = ++run.current
    setState(s => (s.loading ? s : { ...s, loading: true }))
    load().then(
      data => id === run.current && setState({ data, loading: false, error: false, err: null }),
      err => id === run.current && setState(s => ({ data: s.data, loading: false, error: true, err })),
    )
    return () => {
      run.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => setTick(t => t + 1), [])
  return { ...state, reload }
}
