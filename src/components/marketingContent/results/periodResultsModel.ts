import { PLATFORMS, type Platform } from '@/api/marketingContentApi'
import { PROGRAMS_INSIGHTS_PAGE } from '@/api/marketingResultsApi'
import type { PeriodQuery, PeriodResultsAvailable } from '@/api/marketingPeriodResultsApi'
import { RESULTS_PAGE_PATH } from '../marketingTabsConfig'
import { readResultsRange } from './resultsModel'

/** Pure helpers of «نتائج الحملات» (the period page), apart from the page for fast refresh and unit tests. */

export interface PeriodState {
  from: string | null
  to: string | null
  tz: string
  campaign: number | null
  platform: Platform | null
}

/** The page's address: `from`, `to`, `tz` (same names as the campaign window, so its quick view opens with the same period), `campaign`, `platform`. */
export function readPeriodState(params: URLSearchParams, fallbackTz: string): PeriodState {
  const range = readResultsRange(params, fallbackTz)
  const id = Number(params.get('campaign'))
  const platform = params.get('platform')

  return {
    ...range,
    campaign: Number.isInteger(id) && id > 0 ? id : null,
    platform: platform && (PLATFORMS as readonly string[]).includes(platform) ? (platform as Platform) : null,
  }
}

export function periodQuery(s: PeriodState): PeriodQuery {
  return { from: s.from, to: s.to, tz: s.tz, campaignId: s.campaign, platform: s.platform }
}

/** The calendar day (`Y-m-d`) of an instant in a time zone (the browser's own day when the zone is unknown). */
export function dayIn(at: Date, tz: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at)
    const get = (t: string) => parts.find((x) => x.type === t)?.value ?? ''

    return `${get('year')}-${get('month')}-${get('day')}`
  } catch {
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`
  }
}

/** `Y-m-d` moved by whole days (calendar arithmetic in UTC, so no zone or DST shift). */
function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)

  return d.toISOString().slice(0, 10)
}

/** Quick periods: this month, last 30 days, last 90 days — days of the page's zone (`tz`), not the browser's. */
export function periodPreset(kind: 'month' | '30' | '90', tz: string, now: Date = new Date()): { from: string; to: string } {
  const today = dayIn(now, tz)
  if (kind === 'month') return { from: `${today.slice(0, 8)}01`, to: today }

  return { from: addDays(today, kind === '30' ? -29 : -89), to: today }
}

/**
 * «مؤشرات البرامج والمسارات» with the server's own cross-check query (`{from?, to?, tz}`, never rebuilt here), so the totals compare.
 * Page access is the caller's check.
 */
export function programsCrossCheckHref(data: PeriodResultsAvailable): string | null {
  if (!data.crossCheck) return null
  const q = new URLSearchParams()
  for (const k of ['from', 'to', 'tz'] as const) {
    const v = data.crossCheck.query[k]
    if (v) q.set(k, v)
  }
  const qs = q.toString()

  return `${PROGRAMS_INSIGHTS_PAGE}${qs ? `?${qs}` : ''}`
}

export const PROGRAM_TYPE_LABELS: Record<string, string> = { workshop: 'ورشة', course: 'دورة', path: 'مسار' }

/** «نتائج الحملات» opened inside a narrowing (the overview's campaign / platform), all time, in the given zone. */
export function periodResultsHref(q: { campaign?: number | null; platform?: Platform | null; tz?: string | null } = {}): string {
  const p = new URLSearchParams()
  if (q.campaign) p.set('campaign', String(q.campaign))
  if (q.platform) p.set('platform', q.platform)
  if (q.tz) p.set('tz', q.tz)
  const qs = p.toString()

  return `${RESULTS_PAGE_PATH}${qs ? `?${qs}` : ''}`
}
