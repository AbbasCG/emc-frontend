import { useCallback, useEffect, useState } from 'react'

/**
 * One independently loaded read of an insights page. Like the programs manager dashboard's `useKeyedLoad`, but it keeps the failure
 * itself (`error`) so a 403 can be told apart from a retryable failure. `data` keeps the last good answer while the next one loads.
 */
export type InsightsLoad<T> = {
  data: T | null
  loading: boolean
  error: unknown
  retry: () => void
}

type Result<T> = { key: string; ok: true; data: T } | { key: string; ok: false; error: unknown }

/** Runs `load` whenever `key` changes (and on retry); `key` must carry every input of `load`. `null` = nothing to load. */
export function useInsightsLoad<T>(key: string | null, load: () => Promise<T>): InsightsLoad<T> {
  const [attempt, setAttempt] = useState(0)
  const requestKey = key === null ? null : `${key}#${attempt}`
  const [result, setResult] = useState<Result<T> | null>(null)
  const [shown, setShown] = useState<{ data: T } | null>(null)

  useEffect(() => {
    if (requestKey === null) return
    let alive = true
    load().then(
      (data) => {
        if (!alive) return
        setResult({ key: requestKey, ok: true, data })
        setShown({ data })
      },
      (error: unknown) => {
        if (alive) setResult({ key: requestKey, ok: false, error })
      },
    )

    return () => {
      alive = false
    }
    // `requestKey` carries every input of `load` (the closure is rebuilt each render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey])

  const retry = useCallback(() => setAttempt((a) => a + 1), [])
  if (requestKey === null) return { data: null, loading: false, error: null, retry }
  const current = result?.key === requestKey ? result : null

  return {
    data: current?.ok ? current.data : (shown?.data ?? null),
    loading: current === null,
    error: current !== null && !current.ok ? current.error : null,
    retry,
  }
}
