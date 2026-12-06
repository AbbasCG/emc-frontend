import { useState } from 'react'
import { useFetch } from './useFetch'

export type UseFetchRetainedResult<T> = {
  /** The payload of the CURRENT deps: the last good one, kept through a failed refresh; null for other deps (never another record's data). */
  data: T | null
  loading: boolean
  /** A failure with nothing to show (first load). */
  error: unknown
  /** A failed refresh while the last good payload is still shown: say so, do not blank the screen. */
  refreshError: unknown
  refetch: () => Promise<void>
}

function sameDeps(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((d, i) => Object.is(d, b[i]))
}

/**
 * `useFetch`, except that a failed REFETCH does not wipe the screen (useFetch clears `data` on failure) and the payload of previous deps
 * is never handed out for new ones (useFetch keeps showing the old record while the new one loads).
 */
export function useFetchRetained<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[]): UseFetchRetainedResult<T> {
  const r = useFetch(fn, deps)
  const [kept, setKept] = useState<{ deps: unknown[]; data: T } | null>(null)

  // adjusting state while rendering (react.dev): remember each payload together with the deps it was loaded for
  let current = kept
  if (r.data !== null && (kept === null || kept.data !== r.data)) {
    current = { deps, data: r.data }
    setKept(current)
  }

  const data = current !== null && sameDeps(current.deps, deps) ? current.data : null
  const failed = r.error != null && !r.loading

  return { data, loading: r.loading, error: data === null ? r.error : null, refreshError: data !== null && failed ? r.error : null, refetch: r.refetch }
}
