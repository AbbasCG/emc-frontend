import { useCallback, useEffect, useState } from 'react'

/**
 * One independently loaded piece of the dashboard. `data` keeps the last good answer while the next one loads or after a refresh failed
 * (`failed` then says so), so one slow or failing request never blanks a section — let alone the page.
 */
export type SectionLoad<T> = {
  data: T | null
  loading: boolean
  failed: boolean
  retry: () => void
}

type Result<T> = { key: string; ok: true; data: T } | { key: string; ok: false }

/**
 * Runs `load` whenever `key` changes (and on retry). `key` must carry every input of `load`; a stale answer that arrives after a newer
 * request started is dropped. `key === null` = nothing to load (data null, not loading).
 */
export function useKeyedLoad<T>(key: string | null, load: () => Promise<T>): SectionLoad<T> {
  const [attempt, setAttempt] = useState(0)
  const requestKey = key === null ? null : `${key}#${attempt}`
  const [result, setResult] = useState<Result<T> | null>(null)
  const [shown, setShown] = useState<{ key: string; data: T } | null>(null)

  useEffect(() => {
    if (requestKey === null) return
    let alive = true
    load().then(
      (data) => {
        if (!alive) return
        setResult({ key: requestKey, ok: true, data })
        setShown({ key: requestKey, data })
      },
      () => {
        if (alive) setResult({ key: requestKey, ok: false })
      },
    )

    return () => {
      alive = false
    }
    // `requestKey` carries every input of `load` (the closure is rebuilt each render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey])

  const retry = useCallback(() => setAttempt((a) => a + 1), [])
  if (requestKey === null) return { data: null, loading: false, failed: false, retry }
  const current = result?.key === requestKey ? result : null

  return {
    data: current?.ok ? current.data : (shown?.data ?? null),
    loading: current === null,
    failed: current !== null && !current.ok,
    retry,
  }
}
