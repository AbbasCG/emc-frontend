import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import type { DrillParams, InsightsFilters, InsightsType } from '@/api/insightsApi'
import { drillFromSearch, filtersFromSearch, filtersKey, itemFromSearch, writeDrill, writeFilters, type DrillState } from './insightsFormat'

/**
 * The URL state of an insights page: the filters, the open drill-down (metric, its keys and page) and, on the quality page, the open
 * per-program window. Filter changes replace the history entry; opening a window pushes one, so «رجوع» closes it.
 */
export function useInsightsUrl() {
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.toString()

  const sp = useMemo(() => new URLSearchParams(search), [search])
  const filters = useMemo(() => filtersFromSearch(sp), [sp])
  const key = filtersKey(filters)
  const drill = useMemo(() => drillFromSearch(sp), [sp])
  const item = useMemo(() => itemFromSearch(sp), [sp])

  const setFilters = useCallback(
    (next: Partial<InsightsFilters>) => {
      setSearchParams((prev) => writeDrill(writeFilters(prev, { ...filtersFromSearch(prev), ...next }), null), { replace: true })
    },
    [setSearchParams],
  )

  const openDrill = useCallback(
    (metric: string, params: DrillParams = {}) => {
      setSearchParams((prev) => writeDrill(prev, { metric, params, page: 1 }))
    },
    [setSearchParams],
  )

  const setDrillPage = useCallback(
    (page: number) => {
      setSearchParams((prev) => {
        const current = drillFromSearch(prev)

        return current ? writeDrill(prev, { ...current, page }) : prev
      }, { replace: true })
    },
    [setSearchParams],
  )

  const closeDrill = useCallback(() => {
    setSearchParams((prev) => writeDrill(prev, null), { replace: true })
  }, [setSearchParams])

  const openItem = useCallback(
    (type: InsightsType, id: number) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.set('item', `${type}:${id}`)

        return next
      })
    },
    [setSearchParams],
  )

  const closeItem = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('item')

      return next
    }, { replace: true })
  }, [setSearchParams])

  return { filters, filtersKey: key, drill, item, setFilters, openDrill, setDrillPage, closeDrill, openItem, closeItem }
}

export type { DrillState }
