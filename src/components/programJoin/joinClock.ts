import { useEffect, useState } from 'react'
import type { JoinCardItem } from '@/api/studentProgramJoinApi'

/** The cards are fetched again this often while the dashboard is open (and on focus, and after a registration). */
export const JOIN_CARDS_REFRESH_MS = 60_000

/** The longest a single timer waits: cheap, and a throttled background tab still catches up quickly. */
export const JOIN_RECHECK_MS = 30_000

export type EffectiveJoinItem = JoinCardItem & { effectiveState: 'upcoming' | 'open' }

/**
 * The cards as they stand at `nowMs` (server clock): an ended meeting is gone, one whose `opensAt` has passed is open. The server's own
 * `open` is kept (it answered later than it decided). The join POST still has the last word on every click.
 */
export function effectiveJoinItems(items: readonly JoinCardItem[], nowMs: number): EffectiveJoinItem[] {
  return items
    .filter((i) => Date.parse(i.occurrence.endsAt) > nowMs)
    .map((i) => ({ ...i, effectiveState: i.state === 'open' || Date.parse(i.occurrence.opensAt) <= nowMs ? 'open' : 'upcoming' }))
}

/** The next instant (ms, server clock) at which any card changes: an `opensAt` or an `endsAt` still ahead. */
export function nextJoinBoundary(items: readonly JoinCardItem[], nowMs: number): number | null {
  let next: number | null = null
  for (const i of items) {
    for (const iso of [i.occurrence.opensAt, i.occurrence.endsAt]) {
      const t = Date.parse(iso)
      if (Number.isFinite(t) && t > nowMs && (next === null || t < next)) next = t
    }
  }

  return next
}

/**
 * The server's clock (browser clock + `offsetMs`), re-read exactly when a card opens or ends (timer to the next boundary, capped at
 * `JOIN_RECHECK_MS`), when the tab becomes visible and when the window regains focus. No reload, no polling of the server for this.
 */
export function useJoinClock(items: readonly JoinCardItem[], offsetMs: number): number {
  const [now, setNow] = useState(() => Date.now() + offsetMs)

  useEffect(() => {
    let timer: number | undefined
    const check = () => {
      window.clearTimeout(timer)
      const current = Date.now() + offsetMs
      setNow(current)
      const next = nextJoinBoundary(items, current)
      if (next !== null) timer = window.setTimeout(check, Math.min(next - current + 50, JOIN_RECHECK_MS))
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    // first look asynchronously: new cards may carry different instants than the clock last saw
    timer = window.setTimeout(check, 0)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', check)

    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', check)
    }
  }, [items, offsetMs])

  return now
}
