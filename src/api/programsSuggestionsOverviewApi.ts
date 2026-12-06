import axios from 'axios'
import apiClient from './axios'

/**
 * «أثر اقتراحات الورش» — `GET /admin/programs-suggestions/overview` (same access as the attendance overview). Aggregates only: how many
 * people saw a dashboard suggestion, registered through it, are still pending, joined afterwards, and where every active registration
 * came from. Totals cover every matching workshop, not just the page.
 * Newer servers add `engaged` (people who clicked a suggestion's action, recorded server-side) and `definitions` (short Arabic notes on
 * how the sources are counted). Both are read defensively: `null` when an older server leaves them out, and the UI then hides them.
 */

export type SourceCounts = { dashboard_suggestion: number; whatsapp: number; share_link: number; other: number; unknown: number }

/** The Arabic name of every acquisition source, in display order (shared by the impact section and the dashboard's performance view). */
export const SUGGESTION_SOURCE_LABELS: readonly { key: keyof SourceCounts; label: string }[] = [
  { key: 'dashboard_suggestion', label: 'اقتراح اللوحة' },
  { key: 'whatsapp', label: 'واتساب' },
  { key: 'share_link', label: 'رابط المشاركة' },
  { key: 'other', label: 'أخرى' },
  { key: 'unknown', label: 'غير معروف' },
]

export type SuggestionImpactRow = {
  course: { id: number; title: string; slug: string | null }
  startsAt: string | null
  viewers: number
  /** Unique people who clicked a suggestion's action; null when the server does not send it. */
  engaged: number | null
  registeredViaSuggestion: number
  pendingViaSuggestion: number
  joinedAfter: number
  bySource: SourceCounts
}

export type SuggestionImpactTotals = Omit<SuggestionImpactRow, 'course' | 'startsAt'>

/** How the server counts each source, in its own words. Only the keys the server sent. */
export type SuggestionImpactDefinitions = Partial<Record<'dashboard_suggestion' | 'whatsapp' | 'share_link', string>>

export type SuggestionImpact = {
  rows: SuggestionImpactRow[]
  totals: SuggestionImpactTotals
  /** null when the server sent no usable definition. */
  definitions: SuggestionImpactDefinitions | null
  pagination: { page: number; perPage: number; total: number; lastPage: number }
}

export type SuggestionImpactFilters = {
  from: string | null
  to: string | null
  page: number
  perPage: number
  /** The viewer's IANA zone (programs manager dashboard): from/to are then local days in it. Left out = Amsterdam days. */
  tz?: string | null
  /** Only workshops of this instructor (same meaning as the attendance overview). */
  instructorId?: number | null
}

function rec(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function count(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : Number.NaN

  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null
}

function sources(v: unknown): SourceCounts {
  const r = rec(v) ?? {}

  return {
    dashboard_suggestion: count(r.dashboard_suggestion),
    whatsapp: count(r.whatsapp),
    share_link: count(r.share_link),
    other: count(r.other),
    unknown: count(r.unknown),
  }
}

function optionalCount(v: unknown): number | null {
  return v === undefined || v === null ? null : count(v)
}

const DEFINITION_KEYS = ['dashboard_suggestion', 'whatsapp', 'share_link'] as const

function definitions(v: unknown): SuggestionImpactDefinitions | null {
  const r = rec(v)
  if (!r) return null
  const out: SuggestionImpactDefinitions = {}
  for (const k of DEFINITION_KEYS) {
    const text = str(r[k])
    if (text) out[k] = text.trim().slice(0, 300)
  }

  return Object.keys(out).length > 0 ? out : null
}

function numbers(r: Record<string, unknown>): SuggestionImpactTotals {
  return {
    viewers: count(r.viewers),
    engaged: optionalCount(r.engaged),
    registeredViaSuggestion: count(r.registered_via_suggestion),
    pendingViaSuggestion: count(r.pending_via_suggestion),
    joinedAfter: count(r.joined_after),
    bySource: sources(r.by_source),
  }
}

function normalizeRow(raw: unknown): SuggestionImpactRow | null {
  const r = rec(raw)
  if (!r) return null
  const c = rec(r.course) ?? {}
  const id = count(c.id)
  if (id === 0) return null

  return { course: { id, title: str(c.title) ?? `#${id}`, slug: str(c.slug) }, startsAt: str(r.starts_at), ...numbers(r) }
}

export function normalizeSuggestionImpact(body: unknown): SuggestionImpact {
  const top = rec(body) ?? {}
  const root = rec(top.data) && !Array.isArray(top.data) ? { ...top, ...(rec(top.data) ?? {}) } : top
  const list = [root.items, root.rows, root.workshops, Array.isArray(top.data) ? top.data : null].find(Array.isArray) as unknown[] | undefined
  const rows = (list ?? []).map(normalizeRow).filter((r): r is SuggestionImpactRow => r !== null)
  const p = rec(root.pagination) ?? rec(root.meta) ?? root
  const perPage = count(p.per_page) || 20
  const total = count(p.total) || rows.length
  const lastPage = Math.max(1, count(p.last_page) || Math.ceil(total / perPage) || 1)

  return {
    rows,
    totals: numbers(rec(root.totals) ?? {}),
    definitions: definitions(root.definitions),
    pagination: { page: Math.max(1, count(p.current_page ?? p.page) || 1), perPage, total, lastPage },
  }
}

export function isSuggestionImpactForbidden(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 403
}

export async function fetchSuggestionImpact(filters: SuggestionImpactFilters): Promise<SuggestionImpact> {
  const params: Record<string, string | number> = { per_page: Math.min(100, Math.max(1, filters.perPage)) }
  if (filters.from) params.from = filters.from
  if (filters.to) params.to = filters.to
  if (filters.page > 1) params.page = filters.page
  if (filters.tz) params.tz = filters.tz
  if (filters.instructorId !== undefined && filters.instructorId !== null && filters.instructorId > 0) params.instructor_id = filters.instructorId
  const res = await apiClient.get<unknown>('/admin/programs-suggestions/overview', { params, skipErrorToast: true })

  return normalizeSuggestionImpact(res.data)
}
