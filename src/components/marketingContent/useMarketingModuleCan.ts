import { useEffect, useState } from 'react'
import { fetchCampaigns, type ModuleCan } from '@/api/marketingContentApi'
import { useOptionalAuth } from '@/contexts/AuthContext'

/**
 * The module's `can` (meta.can of any module list) for the section tabs.
 *
 * A page that reads `can` itself passes it (`given`); it is remembered per signed-in identity, so the next page — or the same page
 * while it reloads after a filter change (`given` back to null) — shows the same tabs instead of dropping «نتائج الحملات» /
 * «صلاحيات المنصات» for a moment. When nothing is known yet (first page of the session, or a page that does not read `can`), it is
 * read once from the smallest list (GET /marketing/content/campaigns?per_page=1). A failed read is NOT kept: the next page tries
 * again. Until known the flagged tabs stay hidden; the API still decides on every page.
 */

let known: { owner: number | null; can: ModuleCan } | null = null
let pending: { owner: number | null; can: Promise<ModuleCan | null> } | null = null

/** Test hook: forget the remembered and pending flags. */
export function resetModuleCanCache(): void {
  known = null
  pending = null
}

/** The flags last seen for this identity (synchronous: what the tabs can show on the first frame). */
export function knownModuleCan(owner: number | null): ModuleCan | null {
  return known && known.owner === owner ? known.can : null
}

function readOnce(owner: number | null): Promise<ModuleCan | null> {
  if (!pending || pending.owner !== owner) {
    const p: Promise<ModuleCan | null> = fetchCampaigns({ per_page: 1 }).then(
      (res) => {
        known = { owner, can: res.meta.can }

        return res.meta.can
      },
      () => {
        // Do not keep a failure: a later page reads again.
        if (pending?.can === p) pending = null

        return null
      },
    )
    pending = { owner, can: p }
  }

  return pending.can
}

export function useMarketingModuleCan(given: ModuleCan | null | undefined, enabled = true): ModuleCan | null {
  const owner = useOptionalAuth()?.user?.id ?? null
  const [fetched, setFetched] = useState<{ owner: number | null; can: ModuleCan } | null>(null)
  const last = knownModuleCan(owner)

  // Remember what a page read (an effect: never written during render).
  useEffect(() => {
    if (given) known = { owner, can: given }
  }, [given, owner])

  const need = enabled && !given && !last

  useEffect(() => {
    if (!need) return
    let alive = true
    void readOnce(owner).then((can) => {
      if (alive && can) setFetched({ owner, can })
    })

    return () => {
      alive = false
    }
  }, [need, owner])

  return given ?? last ?? (fetched && fetched.owner === owner ? fetched.can : null)
}
