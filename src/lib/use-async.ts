import { useCallback, useEffect, useRef, useState } from 'react'

export type Async<T> = { data: T | null; loading: boolean; error: boolean; reload: () => void }

/**
 * Runs an async loader on mount and whenever `deps` change. `reload()` refetches without clearing the data,
 * so the page does not flash empty. A thrown error sets `error`; loaders that report their own failures
 * (like the query modules do) simply return them in `data`.
 */
export function useAsync<T>(load: () => Promise<T>, deps: readonly unknown[]): Async<T> {
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: boolean }>({ data: null, loading: true, error: false })
  const [tick, setTick] = useState(0)
  const run = useRef(0)

  useEffect(() => {
    const id = ++run.current
    load().then(
      data => id === run.current && setState({ data, loading: false, error: false }),
      () => id === run.current && setState(s => ({ data: s.data, loading: false, error: true })),
    )
    return () => {
      run.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => setTick(t => t + 1), [])
  return { ...state, reload }
}
