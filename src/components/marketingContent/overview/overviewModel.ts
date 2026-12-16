import type { AttentionKind, OverviewFilter, OverviewRegistrations, ScheduleDay, ScheduleItem, ScheduleKind, WorkRole } from '@/api/marketingOverviewApi'
import { PLATFORMS, type Platform, type Stage } from '@/api/marketingContentApi'
import { ARABIC_GREGORIAN_LOCALE } from '@/utils/userTimezone'
import { PLATFORM_ORDER } from '../contentDisplay'
import { plannerFilterSearch } from '../planner/plannerQuery'

/** Pure helpers of «نظرة عامة» (kept out of the component files for fast refresh; no planner board code is pulled in). */

const PLANNER_PATH = '/dashboard/marketing/planner'
export const OVERVIEW_PATH = `${PLANNER_PATH}/overview`

/** The card of a piece, a routed window over the planner. */
export const pieceCardHref = (id: number) => `${PLANNER_PATH}/pieces/${id}`

/** The planner URL an indicator opens: exactly the pieces it counted, inside the overview's own campaign / platform narrowing. */
export function indicatorHref(filter: OverviewFilter | null, base: { campaign?: number | null; platform?: Platform | null } = {}): string | null {
  if (!filter) return null

  return `${PLANNER_PATH}${plannerFilterSearch(filter, base)}`
}

const ymd = (s: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))

  return Number.isNaN(d.getTime()) ? null : d
}

/** `Y-m-d` moved by whole days (calendar arithmetic, no zone involved). */
export function shiftDay(date: string, days: number): string | null {
  const d = ymd(date)
  if (!d) return null
  d.setUTCDate(d.getUTCDate() + days)

  return d.toISOString().slice(0, 10)
}

/** «13 ديسمبر» of a `Y-m-d` day. */
export function dayMonthLabel(date: string): string {
  const d = ymd(date)

  return d ? new Intl.DateTimeFormat(ARABIC_GREGORIAN_LOCALE, { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(d) : date
}

/** «13 – 19 ديسمبر 2026» / «29 نوفمبر – 5 ديسمبر 2026». */
export function weekRangeLabel(from: string, to: string): string {
  const a = ymd(from)
  const b = ymd(to)
  if (!a || !b) return ''
  const year = new Intl.DateTimeFormat(ARABIC_GREGORIAN_LOCALE, { timeZone: 'UTC', year: 'numeric' }).format(b)
  const sameMonth = a.getUTCMonth() === b.getUTCMonth()
  const start = sameMonth ? new Intl.DateTimeFormat(ARABIC_GREGORIAN_LOCALE, { timeZone: 'UTC', day: 'numeric' }).format(a) : dayMonthLabel(from)

  return `${start} – ${dayMonthLabel(to)} ${year}`
}

/** «كل الحملات»: the planner (board) inside the overview's own narrowing; the campaign strip there lists every campaign. */
export function allCampaignsHref(base: { campaign?: number | null; platform?: Platform | null } = {}): string {
  const p = new URLSearchParams()
  if (base.campaign) p.set('campaign', String(base.campaign))
  if (base.platform) p.set('platform', base.platform)
  const q = p.toString()

  return q ? `${PLANNER_PATH}?${q}` : PLANNER_PATH
}

/** «فتح التقويم»: the planner calendar on the month of the shown week's first day, inside the overview's narrowing. */
export function calendarHref(weekFrom: string, base: { campaign?: number | null; platform?: Platform | null } = {}): string {
  const p = new URLSearchParams({ view: 'calendar' })
  if (base.campaign) p.set('campaign', String(base.campaign))
  if (base.platform) p.set('platform', base.platform)
  if (/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(weekFrom)) p.set('month', weekFrom.slice(0, 7))

  return `${PLANNER_PATH}?${p.toString()}`
}

/** The server sends at most this many attention lines when it does not say its own cap. */
export const ATTENTION_DEFAULT_LIMIT = 30

/** «12», or «30+» when the list reached the server's cap (more exist than are shown). */
export function attentionCountLabel(length: number, limit: number | null): string {
  const cap = limit ?? ATTENTION_DEFAULT_LIMIT

  return length >= cap ? `${cap}+` : String(length)
}

/** «يحتاج تدخلك» and «تقدم الحملات» show this many rows first; «عرض المزيد» reveals this many more each time. */
export const OVERVIEW_LIST_STEP = 5

/** The page's date line: «الأربعاء 16 ديسمبر 2026» of today in the viewer's zone. */
export function todayLongLabel(timezone: string, now: Date = new Date()): string {
  const fmt = (opts: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat(ARABIC_GREGORIAN_LOCALE, { ...opts, timeZone: timezone }).format(now)
    } catch {
      return new Intl.DateTimeFormat(ARABIC_GREGORIAN_LOCALE, opts).format(now)
    }
  }

  // Weekday and date apart, so the line reads «الأربعاء 2 ديسمبر 2026» (no locale comma between them).
  return `${fmt({ weekday: 'long' })} ${fmt({ day: 'numeric', month: 'long', year: 'numeric' })}`
}

/** One line of the week's schedule: a piece on that day with all its platforms (the server sends one item per platform version). */
export interface ScheduleRow {
  pieceId: number
  title: string
  campaignTitle: string | null
  stage: Stage | null
  kind: ScheduleKind
  late: boolean
  /** The earliest time of the piece that day. */
  at: string | null
  platforms: Platform[]
}

/** A day's items folded into one row per piece, ordered by the earliest time (untimed last), platforms in the module's order. */
/** An ISO time as a number (offsets differ between rows, so strings do not compare); an unreadable one sorts last. */
const instant = (iso: string) => {
  const t = Date.parse(iso)

  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t
}

export function scheduleRows(items: ScheduleItem[]): ScheduleRow[] {
  const rows = new Map<number, ScheduleRow>()
  for (const it of items) {
    const row = rows.get(it.pieceId)
    if (!row) {
      rows.set(it.pieceId, { pieceId: it.pieceId, title: it.title, campaignTitle: it.campaignTitle, stage: it.stage, kind: it.kind, late: it.late, at: it.at, platforms: it.platform ? [it.platform] : [] })
      continue
    }
    row.late ||= it.late
    row.stage ??= it.stage
    if (it.at && (!row.at || instant(it.at) < instant(row.at))) row.at = it.at
    // «منشور» only when every line of the piece that day is published.
    if (it.kind !== 'published' && row.kind === 'published') row.kind = it.kind
    if (it.platform && !row.platforms.includes(it.platform)) row.platforms.push(it.platform)
  }

  return [...rows.values()]
    .map((r) => ({ ...r, platforms: [...r.platforms].sort((a, b) => PLATFORM_ORDER.indexOf(a) - PLATFORM_ORDER.indexOf(b)) }))
    .sort((a, b) => (a.at && b.at ? instant(a.at) - instant(b.at) || 0 : a.at ? -1 : b.at ? 1 : 0))
}

/** The week's lines in publishing order: the days as the server sent them (Sunday → Saturday), each day's pieces by time. */
export function scheduleLines(days: ScheduleDay[]): { day: ScheduleDay; row: ScheduleRow }[] {
  return days.flatMap((day) => scheduleRows(day.items).map((row) => ({ day, row })))
}

/** Today's `Y-m-d` in a zone. */
export function todayIn(timezone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  } catch {
    return now.toISOString().slice(0, 10)
  }
}

export const SCHEDULE_KIND_LABELS: Record<ScheduleKind, string> = {
  scheduled: 'مجدول',
  published: 'منشور',
  proposed: 'موعد مقترح',
}

export const WORK_ROLE_LABELS: Record<WorkRole, string> = {
  writer: 'المحتوى',
  designer: 'التصميم',
  platform_owner: 'مسؤول منصة',
}

/** The reason of an attention line when the server sends no label (a late piece is listed once per reason). */
export const ATTENTION_LABELS: Record<AttentionKind, string> = {
  review: 'بانتظار المراجعة',
  content_late: 'النص متأخر',
  design_late: 'التصميم متأخر',
  publish_late: 'النشر متأخر',
  proposed_late: 'مضى موعد النشر المقترح',
  no_content_owner: 'بلا مسؤول محتوى',
  no_designer: 'بلا مصمم',
  platform_without_owner: 'منصة بلا مسؤول',
  campaign_on_hold: 'حملة معلّقة',
}

/** Tone of an attention line: lateness and missing people are urgent, a review or a hold is a notice. */
export function attentionTone(kind: AttentionKind): 'danger' | 'warn' | 'info' {
  if (kind === 'content_late' || kind === 'design_late' || kind === 'publish_late' || kind === 'proposed_late') return 'danger'
  if (kind === 'review') return 'info'

  return 'warn'
}

/** «3 من 5» progress as a 0–100 width (0 when nothing to count). */
export function progressPercent(done: number, total: number): number {
  if (total <= 0) return 0

  return Math.round((Math.min(done, total) / total) * 100)
}

/** «92%» of a 0–1 rate; «—» when there is nothing to measure. */
export function rateLabel(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate * 100)}%`
}

/** «المحتوى: 1 · التصميم: 1» from labelled counts, zeros left out. */
export function partsLabel(parts: [string, number][]): string {
  return parts
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${label}: ${n}`)
    .join(' · ')
}

/** «التسجيلات من روابط المنصات»: the platform links' registrations, and the rest (public link + unknown), from the server's `by_source`. */
export function registrationSplit(reg: Pick<OverviewRegistrations, 'bySource'>): { platforms: number; others: number } {
  let platforms = 0
  let others = 0
  for (const s of reg.bySource) {
    if ((PLATFORMS as readonly string[]).includes(s.source)) platforms += s.registrations
    else others += s.registrations
  }

  return { platforms, others }
}
