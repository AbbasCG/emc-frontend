import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import type { DrillParams, InsightsFilters, InsightsType } from '@/api/insightsApi'
import {
  drillFromSearch,
  filtersFromSearch,
  filtersKey,
  itemFromSearch,
  programItemFromSearch,
  writeDrill,
  writeFilters,
  zoneFromSearch,
  type DrillState,
} from './insightsFormat'

/** The history-state mark of an entry this page pushed to open a window (`drill` or `item`). */
type Opened = 'drill' | 'item'
const openedBy = (state: unknown): Opened | null => {
  const v = state !== null && typeof state === 'object' ? (state as { insightsOpened?: unknown }).insightsOpened : null

  return v === 'drill' || v === 'item' ? v : null
}

/**
 * The URL state of an insights page: the filters, the open drill-down (metric, its keys and page) and, on the quality page, the open
 * per-program window. Filter changes replace the history entry. Opening a window pushes one (marked in its history state), and closing
 * it is the same step undone: back to the entry it was opened from, so «رجوع» after a close never reopens it and «رجوع» while open
 * closes it. A window that came in with the URL itself (a shared link, a reload) has no such entry behind it, so its close replaces.
 */
export function useInsightsUrl() {
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const stateRef = useRef<unknown>(location.state)
  useEffect(() => {
    stateRef.current = location.state
  }, [location.state])
  const search = searchParams.toString()

  const sp = useMemo(() => new URLSearchParams(search), [search])
  const filters = useMemo(() => filtersFromSearch(sp), [sp])
  const key = filtersKey(filters)
  const drill = useMemo(() => drillFromSearch(sp), [sp])
  const item = useMemo(() => itemFromSearch(sp), [sp])
  /** The programs page: the one program its numbers are limited to (`?item=`), and the zone a cross-check link brought (`?tz=`). */
  const programItem = useMemo(() => programItemFromSearch(sp), [sp])
  const urlZone = useMemo(() => zoneFromSearch(sp), [sp])

  const setFilters = useCallback(
    (next: Partial<InsightsFilters>) => {
      setSearchParams((prev) => writeDrill(writeFilters(prev, { ...filtersFromSearch(prev), ...next }), null), { replace: true })
    },
    [setSearchParams],
  )

  const openDrill = useCallback(
    (metric: string, params: DrillParams = {}) => {
      setSearchParams((prev) => writeDrill(prev, { metric, params, page: 1 }), { state: { insightsOpened: 'drill' satisfies Opened } })
    },
    [setSearchParams],
  )

  const setDrillPage = useCallback(
    (page: number) => {
      setSearchParams((prev) => {
        const current = drillFromSearch(prev)

        return current ? writeDrill(prev, { ...current, page }) : prev
      }, { replace: true, state: stateRef.current })
    },
    [setSearchParams],
  )

  const closeDrill = useCallback(() => {
    if (openedBy(stateRef.current) === 'drill') {
      navigate(-1)
      return
    }
    setSearchParams((prev) => writeDrill(prev, null), { replace: true, state: stateRef.current })
  }, [navigate, setSearchParams])

  const openItem = useCallback(
    (type: InsightsType, id: number) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.set('item', `${type}:${id}`)

        return next
      }, { state: { insightsOpened: 'item' satisfies Opened } })
    },
    [setSearchParams],
  )

  const closeItem = useCallback(() => {
    if (openedBy(stateRef.current) === 'item') {
      navigate(-1)
      return
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('item')

      return next
    }, { replace: true, state: stateRef.current })
  }, [navigate, setSearchParams])

  return { filters, filtersKey: key, drill, item, programItem, urlZone, setFilters, openDrill, setDrillPage, closeDrill, openItem, closeItem }
}

export type { DrillState }
