import type { DeliveryMode, DrillParams, InsightsFilters, InsightsType, RequestStatus } from '@/api/insightsApi'
import { formatCount as formatCountBase, formatRate, validYmd } from '@/components/programs-manager/attendanceOverviewFilters'
import { ARABIC_GREGORIAN_LOCALE, formatInZone, isValidTimezone } from '@/utils/userTimezone'

/** Shown in a panel whose block the server did not send (an omitted block never breaks the page). */
export const BLOCK_MISSING = 'لا تتوفر بيانات هذا القسم حاليًا'

/* ── numbers ──────────────────────────────────────────────────────────── */

/** A whole count; a missing or unreadable value is «—», never a crash or a made-up 0. */
export function formatCount(n: number | null | undefined): string {
  return typeof n === 'number' && Number.isFinite(n) ? formatCountBase(n) : '—'
}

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

const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * A calendar day the server already resolved in the viewer's zone ("2026-12-15"): the date only, «15 ديسمبر 2026», read as that day
 * itself (never as UTC midnight shifted into a zone, which could show the day before or a made-up 01:00).
 */
export function formatDay(ymd: string | null | undefined): string {
  const m = DAY_ONLY.exec(ymd ?? '')
  if (!m) return '—'
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const at = new Date(Date.UTC(y, mo - 1, d))
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== mo - 1 || at.getUTCDate() !== d) return '—'

  return new Intl.DateTimeFormat(ARABIC_GREGORIAN_LOCALE, { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(at)
}

/**
 * One instant in the viewer's zone, 24h: «12 ديسمبر 2026، 18:30»; «—» when missing or unreadable. A day-only value (Y-m-d) is shown as
 * that date alone (see formatDay), so a column the server sends as a day never gains a time or a zone shift.
 */
export function formatInstant(iso: string | null | undefined, tz: string): string {
  if (!iso) return '—'
  if (DAY_ONLY.test(iso)) return formatDay(iso)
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
  return [f.from ?? '', f.to ?? '', f.type ?? '', f.deliveryMode ?? '', f.requestStatus ?? '', f.item ?? ''].join('|')
}

/**
 * The programs page's `?item=`: ONE program, as the server reads it (`course:12` / `workshop:12` → `course:12`, `learning_path:7` /
 * `path:7` → `learning_path:7`); anything else is no narrowing. (The quality page's `?item=` opens its per-program window instead.)
 */
export function programItemFromSearch(sp: URLSearchParams): string | null {
  const m = /^(course|workshop|learning_path|path):([1-9]\d{0,17})$/.exec(sp.get('item') ?? '')
  if (!m) return null

  return `${m[1] === 'learning_path' || m[1] === 'path' ? 'learning_path' : 'course'}:${m[2]}`
}

/** A `?tz=` the page was opened with (a cross-check link from «نتائج الحملة» carries its own zone): a valid IANA zone, else null. */
export function zoneFromSearch(sp: URLSearchParams): string | null {
  const v = sp.get('tz')

  return isValidTimezone(v) ? v : null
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
