import { useEffect, useState } from 'react'
import type { ShareAction } from '@/api/programJourneyApi'
import { safeEnrollmentRedirect } from '@/utils/enrollmentRedirect'

/**
 * Shared by the joining page `/programs/{slug}` and the program's public page (`/workshops/{slug}`, `/courses/{slug}`): the action
 * styles, the internal-address guard and the «wait» → «join» clock of the server's share action.
 */

export const SHARE_PRIMARY =
  'inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-customOrange px-7 font-extrabold text-white shadow-lg shadow-orange-100 transition hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-60'
export const SHARE_SECONDARY = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-black text-deepBlue transition hover:bg-slate-50 disabled:opacity-60'

/** A server `href` is followed only when it is an internal path (or this very site): never an arbitrary address. */
export function internalHref(href: string | null): string | null {
  if (!href) return null
  const direct = safeEnrollmentRedirect(href)
  if (direct) return direct
  try {
    const u = new URL(href)
    if (typeof window !== 'undefined' && u.origin === window.location.origin) return safeEnrollmentRedirect(u.pathname + u.search + u.hash)
  } catch {
    /* not a URL */
  }

  return null
}

/** The longest a single timer waits: long enough to be cheap, short enough that a throttled background tab catches up quickly. */
const WAIT_RECHECK_MS = 30_000

/**
 * «wait» → «join» without a reload: the share already carries `opensAt`, so the page compares it with the clock on a timer, when the tab
 * becomes visible again and when the window regains focus. The server still decides at the join call (a refusal is shown as such).
 */
export function useEffectiveAction(action: ShareAction): ShareAction {
  const opensMs = action.type === 'wait' && action.opensAt ? Date.parse(action.opensAt) : Number.NaN
  const [now, setNow] = useState(() => Date.now())
  const open = Number.isFinite(opensMs) && now >= opensMs

  useEffect(() => {
    if (!Number.isFinite(opensMs)) return
    let timer: number | undefined
    const check = () => {
      window.clearTimeout(timer)
      const current = Date.now()
      setNow(current)
      const remaining = opensMs - current
      if (remaining > 0) timer = window.setTimeout(check, Math.min(remaining + 50, WAIT_RECHECK_MS))
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    // first look asynchronously (a new share may carry a different opening time than the clock last saw)
    timer = window.setTimeout(check, 0)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', check)

    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', check)
    }
  }, [opensMs])

  return action.type === 'wait' && open ? { ...action, type: 'join' } : action
}
