import { useCallback, useEffect, useState } from 'react'
import { EMPTY_SIDEBAR_ORDER, getSidebarOrder, resetSidebarOrder, saveSidebarOrder, type SidebarOrderState } from '@/api/sidebarOrderApi'

/**
 * The signed-in account's saved sidebar order: loaded once per user id, refetched when the user changes. A failed load
 * falls back to the system default order silently (not eligible, no order), so the menu never waits on it.
 */
export function useSidebarOrder(userId: string | number | null | undefined) {
  const key = userId == null || userId === '' ? null : String(userId)
  const [loaded, setLoaded] = useState<{ key: string; state: SidebarOrderState } | null>(null)

  useEffect(() => {
    if (key === null) return
    let cancelled = false
    getSidebarOrder()
      .then((state) => {
        if (!cancelled) setLoaded({ key, state })
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key, state: EMPTY_SIDEBAR_ORDER })
      })
    return () => {
      cancelled = true
    }
  }, [key])

  // Another account's answer never leaks into this one while the refetch is in flight.
  const state = loaded !== null && loaded.key === key ? loaded.state : EMPTY_SIDEBAR_ORDER

  const save = useCallback(
    async (order: string[]) => {
      const next = await saveSidebarOrder(order)
      if (key !== null) setLoaded({ key, state: { ...next, eligible: true } })
      return next
    },
    [key],
  )

  const reset = useCallback(async () => {
    const next = await resetSidebarOrder()
    if (key !== null) setLoaded({ key, state: { ...next, eligible: true, order: [], customized: false } })
    return next
  }, [key])

  return { ...state, save, reset }
}
