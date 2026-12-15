import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { fetchMyPageAccess, type EffectivePageAccessRow } from '@/api/accessControlApi'
import { useAuth } from '@/contexts/AuthContext'
import { findPageForPath, isPathAllowed } from '@/utils/pageAccessMatch'

/**
 * EFFECTIVE PAGE ACCESS — the frontend's single source of page visibility.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THE BACKEND IS AUTHORITATIVE
 * ─────────────────────────────────────────────────────────────────────────
 * This context holds a CACHE of a decision the backend made, never a decision
 * of its own. It contains no role list, no department logic and no precedence
 * rules; it fetches /auth/me/page-access once per session and reads the answer.
 * Hiding a page here protects nothing on its own — every endpoint behind it
 * enforces its own authorization on every request, and always will.
 *
 * PAGE ACCESS != BUSINESS AUTHORIZATION: a visible page never implies that the
 * actions inside it are permitted.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * NOTHING IS PERSISTED
 * ─────────────────────────────────────────────────────────────────────────
 * The manifest lives in memory for the lifetime of the tab and is deliberately
 * NOT written to localStorage or sessionStorage. Persisted authorization can be
 * edited by the user, survives a revocation, and outlives the session it was
 * issued for. It is re-fetched whenever the authenticated identity changes.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FAILURE IS NEVER A GRANT
 * ─────────────────────────────────────────────────────────────────────────
 * `status` distinguishes "still loading" from "loaded" from "failed", so a
 * consumer can hold rendering rather than briefly showing a page the user may
 * not have. A network failure leaves the manifest empty, which grants nothing.
 */

export type PageAccessStatus = 'idle' | 'loading' | 'ready' | 'error'

export type PageAccessContextValue = {
  status: PageAccessStatus
  /** Every catalog capability with the backend's decision and provenance. */
  pages: EffectivePageAccessRow[]
  /** Fast membership set for the allowed capabilities. */
  allowedKeys: ReadonlySet<string>
  /** True once a decision is available to act on. */
  isReady: boolean
  /** May this capability key be opened? Unknown keys are not allowed. */
  canAccessKey: (key: string) => boolean
  /**
   * May this URL be opened? `null` means no catalog capability owns the path,
   * which is not the same as a denial — see pageAccessMatch.isPathAllowed.
   */
  canAccessPath: (pathname: string) => boolean | null
  /** The capability owning a path, for labels and denial reasons. */
  pageForPath: (pathname: string) => EffectivePageAccessRow | null
  refresh: () => Promise<void>
}

const PageAccessContext = createContext<PageAccessContextValue | null>(null)

export function PageAccessProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, user } = useAuth()
  const [pages, setPages] = useState<EffectivePageAccessRow[]>([])
  const [status, setStatus] = useState<PageAccessStatus>('idle')

  // Guards against a slow response for a previous identity overwriting a newer
  // one — switching accounts must never resolve to the old user's access.
  const requestRef = useRef(0)
  const lastLoadedAt = useRef(0)

  const load = useCallback(async () => {
    const requestId = ++requestRef.current
    setStatus('loading')

    try {
      const manifest = await fetchMyPageAccess()
      if (requestId !== requestRef.current) return
      setPages(manifest.pages)
      setStatus('ready')
      lastLoadedAt.current = Date.now()
    } catch {
      if (requestId !== requestRef.current) return
      // Deliberately clear: a failed manifest must not leave stale grants in
      // place, and an empty manifest grants nothing.
      setPages([])
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    if (!isAuthenticated) {
      requestRef.current++
      // eslint-disable-next-line react-hooks/set-state-in-effect -- drops the cached pages when the user signs out
      setPages([])
      setStatus('idle')
      return
    }

    void load()
  }, [isAuthenticated, user?.id, load])

  // An admin can change someone's access while that person has the app open. Re-read the
  // manifest quietly whenever the tab comes back into view (at most once a minute), so a new
  // grant or revoke reaches the menu without a re-login. It never flips the status to
  // `loading` (which would blank the menu), and a failed quiet refresh keeps the last decision
  // the backend made rather than inventing a new one.
  useEffect(() => {
    if (!isAuthenticated) return

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastLoadedAt.current < 60_000) return

      const requestId = ++requestRef.current
      fetchMyPageAccess()
        .then((manifest) => {
          if (requestId !== requestRef.current) return
          setPages(manifest.pages)
          setStatus('ready')
          lastLoadedAt.current = Date.now()
        })
        .catch(() => {
          // Keep the previous decision; only an explicit load() clears it.
        })
    }

    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [isAuthenticated])

  const value = useMemo<PageAccessContextValue>(() => {
    const allowedKeys = new Set(pages.filter((p) => p.allowed).map((p) => p.key))

    return {
      status,
      pages,
      allowedKeys,
      isReady: status === 'ready',
      canAccessKey: (key: string) => allowedKeys.has(key),
      canAccessPath: (pathname: string) => isPathAllowed(pages, pathname),
      pageForPath: (pathname: string) => findPageForPath(pages, pathname),
      refresh: load,
    }
  }, [pages, status, load])

  return <PageAccessContext.Provider value={value}>{children}</PageAccessContext.Provider>
}

/** The manifest when a provider is mounted, null otherwise (a component rendered on its own, e.g. in a unit test). */
// eslint-disable-next-line react-refresh/only-export-components -- the hook lives beside its provider, like usePageAccess
export function useOptionalPageAccess(): PageAccessContextValue | null {
  return useContext(PageAccessContext)
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook lives beside its provider; 23 modules and 11 test mocks import it from this path
export function usePageAccess(): PageAccessContextValue {
  const ctx = useContext(PageAccessContext)

  if (!ctx) {
    throw new Error('usePageAccess must be used within a PageAccessProvider')
  }

  return ctx
}
