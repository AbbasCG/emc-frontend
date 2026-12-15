import type { DeliveryMode, DrillParams, InsightsFilters, InsightsType, RequestStatus } from '@/api/insightsApi'
import { formatCount, formatRate, validYmd } from '@/components/programs-manager/attendanceOverviewFilters'
import { formatInZone } from '@/utils/userTimezone'

export { formatCount }

/* ── numbers ──────────────────────────────────────────────────────────── */

/** A 0..1 ratio as a percentage with one decimal; null (nothing to divide by) is «—», never 0%. */
export function formatRatio(ratio: number | null | undefined): string {
  return ratio === null || ratio === undefined || Number.isNaN(ratio) ? '—' : formatRate(ratio * 100)
}

/** Hours with one decimal, and the days beside them once it is a day or more; null is «—». */
export function formatHours(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || Number.isNaN(hours)) return '—'
  const h = `${hours.toFixed(1)} ساعة`

  return hours >= 24 ? `${h} (${(hours / 24).toFixed(1)} يوم)` : h
}

/** One instant in the viewer's zone, 24h: «12 ديسمبر 2026، 18:30»; «—» when missing or unreadable. */
export function formatInstant(iso: string | null | undefined, tz: string): string {
  if (!iso) return '—'
  const m = formatInZone(iso, tz)

  return m ? `${m.dateLabel}، ${m.startLabel}` : '—'
}

/* ── labels ───────────────────────────────────────────────────────────── */

export const TYPE_OPTIONS: { key: InsightsType | null; label: string }[] = [
  { key: null, label: 'الكل' },
  { key: 'workshop', label: 'ورش' },
  { key: 'course', label: 'دورات' },
  { key: 'path', label: 'مسارات' },
]

export const MODE_OPTIONS: { key: DeliveryMode | null; label: string }[] = [
  { key: null, label: 'الكل' },
  { key: 'in_person', label: 'حضوري' },
  { key: 'remote', label: 'عن بُعد' },
  { key: 'hybrid', label: 'مدمج' },
]

export const STATUS_OPTIONS: { key: RequestStatus | null; label: string }[] = [
  { key: null, label: 'كل الطلبات' },
  { key: 'in_progress', label: 'قيد المراحل' },
  { key: 'final_approved', label: 'معتمدة نهائيًا' },
  { key: 'rejected', label: 'مرفوضة' },
]

export function deliveryModeLabel(mode: string | null | undefined): string {
  return MODE_OPTIONS.find((m) => m.key === mode)?.label ?? '—'
}

const BASIS_LABELS: Record<string, string> = {
  submitted_at: 'تاريخ تقديم الطلب',
  decided_at: 'تاريخ القرار',
  meeting_starts_at: 'مواعيد إقامة اللقاءات',
}

/** «تاريخ القرار» for `decided_at`; an unknown basis is shown as sent. */
export function periodBasisLabel(basis: string | null | undefined): string {
  return basis ? (BASIS_LABELS[basis] ?? basis) : '—'
}

/* ── URL state ────────────────────────────────────────────────────────── */

const TYPES: readonly string[] = ['workshop', 'course', 'path']
const MODES: readonly string[] = ['in_person', 'remote', 'hybrid']
const STATUSES: readonly string[] = ['in_progress', 'final_approved', 'rejected']

/** The filters kept in the page URL (same names as the API): from, to, type, delivery_mode, request_status. */
export function filtersFromSearch(sp: URLSearchParams): InsightsFilters {
  const pick = <T extends string>(key: string, allowed: readonly string[]) => {
    const v = sp.get(key)

    return v !== null && allowed.includes(v) ? (v as T) : null
  }

  let from = validYmd(sp.get('from'))
  let to = validYmd(sp.get('to'))
  // a reversed range is read the way it was meant (the server refuses to < from)
  if (from && to && from > to) [from, to] = [to, from]

  return {
    from,
    to,
    type: pick<InsightsType>('type', TYPES),
    deliveryMode: pick<DeliveryMode>('delivery_mode', MODES),
    requestStatus: pick<RequestStatus>('request_status', STATUSES),
  }
}

export function writeFilters(base: URLSearchParams, f: InsightsFilters): URLSearchParams {
  const next = new URLSearchParams(base)
  const put = (key: string, value: string | null) => (value ? next.set(key, value) : next.delete(key))
  put('from', f.from)
  put('to', f.to)
  put('type', f.type)
  put('delivery_mode', f.deliveryMode)
  put('request_status', f.requestStatus)

  return next
}

/** A stable key of the filters (the summary reloads when it changes). */
export function filtersKey(f: InsightsFilters): string {
  return [f.from ?? '', f.to ?? '', f.type ?? '', f.deliveryMode ?? '', f.requestStatus ?? ''].join('|')
}

/** The open drill-down, kept in the URL (`drill=metric`, `drill_<key>=…`, `drill_page`) so «رجوع» from a linked page reopens it. */
export type DrillState = { metric: string; params: DrillParams; page: number }

const DRILL_PREFIX = 'drill_'

export function drillFromSearch(sp: URLSearchParams): DrillState | null {
  const metric = sp.get('drill')
  if (!metric) return null
  const params: DrillParams = {}
  let page = 1
  sp.forEach((value, key) => {
    if (!key.startsWith(DRILL_PREFIX)) return
    const name = key.slice(DRILL_PREFIX.length)
    if (name === 'page') {
      const n = Number(value)
      page = Number.isInteger(n) && n > 0 ? n : 1
    } else if (/^[a-z_]+$/.test(name)) {
      params[name] = value
    }
  })

  return { metric, params, page }
}

export function writeDrill(base: URLSearchParams, drill: DrillState | null): URLSearchParams {
  const next = new URLSearchParams(base)
  for (const key of [...next.keys()]) {
    if (key === 'drill' || key.startsWith(DRILL_PREFIX)) next.delete(key)
  }
  if (drill) {
    next.set('drill', drill.metric)
    for (const [k, v] of Object.entries(drill.params)) next.set(`${DRILL_PREFIX}${k}`, v)
    if (drill.page > 1) next.set(`${DRILL_PREFIX}page`, String(drill.page))
  }

  return next
}

/** The quality detail window: `item=workshop:12`. */
export function itemFromSearch(sp: URLSearchParams): { type: InsightsType; id: number } | null {
  const m = /^(workshop|course|path):(\d+)$/.exec(sp.get('item') ?? '')

  return m ? { type: m[1] as InsightsType, id: Number(m[2]) } : null
}
