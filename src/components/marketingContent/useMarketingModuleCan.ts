import { useEffect, useState } from 'react'
import { fetchCampaigns, type ModuleCan } from '@/api/marketingContentApi'
import { useOptionalAuth } from '@/contexts/AuthContext'

/**
 * The module's `can` (meta.can of any module list) for the section tabs on pages that do not read it themselves (materials,
 * «صلاحيات المنصات»): read once per signed-in identity from the smallest list (GET /marketing/content/campaigns?per_page=1).
 * A page that already holds `can` passes it to the tabs instead, and nothing is fetched; `null` = the page is still reading it
 * (nothing fetched, the flagged tabs wait); `undefined` = the page does not read it (fetched here). A failed read is simply null (the tabs
 * that need a flag stay hidden; the API still decides on every page).
 */

let cache: { owner: number | null; can: Promise<ModuleCan | null> } | null = null

/** Test hook: forget the cached flags. */
export function resetModuleCanCache(): void {
  cache = null
}

export function useMarketingModuleCan(given: ModuleCan | null | undefined, enabled = true): ModuleCan | null {
  const owner = useOptionalAuth()?.user?.id ?? null
  const [fetched, setFetched] = useState<ModuleCan | null>(null)
  const need = enabled && given === undefined

  useEffect(() => {
    if (!need) return
    let alive = true
    if (!cache || cache.owner !== owner) {
      cache = { owner, can: fetchCampaigns({ per_page: 1 }).then((res) => res.meta.can, () => null) }
    }
    void cache.can.then((can) => alive && setFetched(can))

    return () => {
      alive = false
    }
  }, [need, owner])

  return given ?? fetched
}
