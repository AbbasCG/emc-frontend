import { LINK_PLATFORMS } from '@/api/marketingResultsApi'
import { PLANNER_PATH } from '../planner/plannerHelpers'

/** Pure helpers of «نتائج الحملة» (kept apart from the window for fast refresh and unit tests). */

export const ZONE_LABELS: Record<string, string> = { 'Asia/Riyadh': 'مكة', 'Europe/Amsterdam': 'هولندا' }

const YMD = /^\d{4}-\d{2}-\d{2}$/
const ymd = (v: string | null): string | null => (v && YMD.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) ? v : null)

function validZone(tz: string | null): string | null {
  if (!tz) return null
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })

    return tz
  } catch {
    return null
  }
}

/** The range in the window's address (`from`, `to`, `tz`); malformed values are ignored. */
export function readResultsRange(params: URLSearchParams, fallbackTz: string): { from: string | null; to: string | null; tz: string } {
  return { from: ymd(params.get('from')), to: ymd(params.get('to')), tz: validZone(params.get('tz')) ?? fallbackTz }
}

/**
 * The platform the window was opened for (an overview narrowed to one platform): its row is highlighted. Display only, never sent
 * to the server (the results always carry every bucket).
 */
export function readResultsPlatform(params: URLSearchParams): string | null {
  const p = params.get('platform')

  return p && (LINK_PLATFORMS as readonly string[]).includes(p) ? p : null
}

/** The Arabic reason a range cannot be read (the server refuses `to` before `from`), or null. */
export function rangeError(from: string | null, to: string | null): string | null {
  return from && to && to < from ? 'يوم النهاية قبل يوم البداية. صحّح الفترة.' : null
}

/**
 * The window's address over the planner; `search` keeps the planner's filters, `query` the overview's scope (from, to, tz) and its
 * platform narrowing (`platform`, highlighted in the window).
 */
export function campaignResultsHref(campaignId: number, search = '', query: Record<string, string | null | undefined> = {}): string {
  const p = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  for (const [k, v] of Object.entries(query)) {
    if (k !== 'from' && k !== 'to' && k !== 'tz' && k !== 'platform') continue
    if (v) p.set(k, v)
    else p.delete(k)
  }
  const qs = p.toString()

  return `${PLANNER_PATH}/campaigns/${campaignId}/results${qs ? `?${qs}` : ''}`
}
