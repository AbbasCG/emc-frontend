import { useCallback, useEffect, useRef, useState } from 'react'
import type { EffectivePageAccessRow } from '@/api/accessControlApi'
import { EMPTY_SIDEBAR_ORDER, getSidebarOrder, resetSidebarOrder, saveSidebarOrder, type SidebarOrderState } from '@/api/sidebarOrderApi'
import { storableSidebarOrder } from '@/utils/sidebarPageIds'

/**
 * The signed-in account's saved sidebar order: loaded once per user id, refetched when the user changes. A failed load
 * falls back to the system default order silently (not eligible, no order), so the menu never waits on it.
 *
 * `pages` is the current effective page-access manifest: a save sends only the ids the server will accept for this account
 * (structural `nav.*`, or an allowed page key), because one refused id makes the server reject the whole list.
 */
export function useSidebarOrder(userId: string | number | null | undefined, pages: readonly EffectivePageAccessRow[] = []) {
  const key = userId == null || userId === '' ? null : String(userId)
  const [loaded, setLoaded] = useState<{ key: string; state: SidebarOrderState } | null>(null)

  // The account the hook currently serves: a save/reset that finishes after a user switch must not write the previous
  // account's answer over the new one's. (Updated after render: refs are not written during render.)
  const keyRef = useRef(key)
  const pagesRef = useRef(pages)
  useEffect(() => {
    keyRef.current = key
    pagesRef.current = pages
  })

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
      const next = await saveSidebarOrder(storableSidebarOrder(order, pagesRef.current))
      if (key !== null) setLoaded((prev) => (keyRef.current === key ? { key, state: { ...next, eligible: true } } : prev))
      return next
    },
    [key],
  )

  const reset = useCallback(async () => {
    const next = await resetSidebarOrder()
    if (key !== null) {
      setLoaded((prev) => (keyRef.current === key ? { key, state: { ...next, eligible: true, order: [], customized: false } } : prev))
    }
    return next
  }, [key])

  return { ...state, save, reset }
}
