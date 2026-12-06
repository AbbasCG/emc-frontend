import { useEffect } from 'react'

/** A focus / visibility reload within this long of the previous one is skipped (both fire together when a tab comes back). */
export const FOCUS_DEBOUNCE_MS = 2_000
/** After a failed load: try again after these delays, then wait for the next regular reload. */
export const RETRY_DELAYS_MS: readonly number[] = [2_000, 5_000, 15_000]

/**
 * Keeps a dashboard list fresh: loads once at mount, every `intervalMs` while the tab is visible, when the tab becomes visible or the
 * window regains focus (debounced), and on each of `events` (explicit refresh signals, never debounced). A failed load is retried with
 * backoff, so one aborted request never leaves a section hidden for good. `load` must reject on failure and be stable.
 */
export function usePolledLoad(load: () => Promise<void>, opts: { enabled: boolean; intervalMs: number; events?: readonly string[] }): void {
  const { enabled, intervalMs } = opts
  const eventsKey = (opts.events ?? []).join('|')

  useEffect(() => {
    if (!enabled) return
    const events = eventsKey ? eventsKey.split('|') : []
    let disposed = false
    let lastStart = 0
    let attempt = 0
    let retryTimer: number | undefined

    // one retry timer at most: overlapping loads that both fail schedule (and count) a single retry
    const scheduleRetry = () => {
      if (disposed || retryTimer !== undefined || attempt >= RETRY_DELAYS_MS.length) return
      retryTimer = window.setTimeout(() => {
        retryTimer = undefined
        // a hidden tab waits: the reload when it becomes visible again covers it
        if (!document.hidden) run()
      }, RETRY_DELAYS_MS[attempt] ?? 0)
      attempt += 1
    }
    const run = () => {
      if (disposed) return
      window.clearTimeout(retryTimer)
      retryTimer = undefined
      lastStart = Date.now()
      load().then(
        () => {
          attempt = 0
        },
        scheduleRetry,
      )
    }
    const debounced = () => {
      if (document.hidden || Date.now() - lastStart < FOCUS_DEBOUNCE_MS) return
      run()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') debounced()
    }
    const onTick = () => {
      if (!document.hidden) run()
    }
    const onEvent = () => {
      attempt = 0
      run()
    }

    const first = window.setTimeout(run, 0)
    const interval = window.setInterval(onTick, intervalMs)
    window.addEventListener('focus', debounced)
    document.addEventListener('visibilitychange', onVisible)
    for (const e of events) window.addEventListener(e, onEvent)

    return () => {
      disposed = true
      window.clearTimeout(first)
      window.clearTimeout(retryTimer)
      window.clearInterval(interval)
      window.removeEventListener('focus', debounced)
      document.removeEventListener('visibilitychange', onVisible)
      for (const e of events) window.removeEventListener(e, onEvent)
    }
  }, [enabled, intervalMs, eventsKey, load])
}
