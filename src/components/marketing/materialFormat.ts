import { PROGRAM_SCHEDULE_LABEL_AR, resolveProgramSchedule } from '@/utils/programSchedule'
import { materialPreviewHref, type MaterialItem, type MaterialType, type RegistrationState } from '@/api/marketingMaterialsApi'
import { formatEnglishPercent } from '@/utils/formatEnglishNumber'

export const TYPE_FILTERS: ReadonlyArray<{ value: MaterialType | ''; label: string }> = [
  { value: '', label: 'الكل' },
  { value: 'workshop', label: 'ورشة' },
  { value: 'course', label: 'دورة' },
  { value: 'path', label: 'مسار' },
]

export const TYPE_LABEL: Record<MaterialType, string> = { workshop: 'ورشة', course: 'دورة', path: 'مسار' }

export const NO_DATE_LABEL = 'لم يُحدَّد الموعد'
export const LINK_UNAVAILABLE_LABEL = 'رابط التسجيل غير متاح'

/** A calendar day (`YYYY-MM-DD`) in Arabic with Latin digits, read as the day itself (no time-zone shift). */
export function formatCalendarDay(ymd: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((ymd ?? '').trim())
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
  if (Number.isNaN(d.getTime())) return null
  try {
    return new Intl.DateTimeFormat('ar', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', numberingSystem: 'latn' }).format(d)
  } catch {
    return `${m[1]}-${m[2]}-${m[3]}`
  }
}

function hhmm(time: string | null | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec((time ?? '').trim())

  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}

/** «12 يناير 2027 · 18:00» (– the end day when it differs), or «لم يُحدَّد الموعد». */
export function materialDateLabel(date: MaterialItem['date']): string {
  const start = formatCalendarDay(date?.start_date)
  if (!date || !start) return NO_DATE_LABEL
  const time = hhmm(date.start_time)
  const end = date.end_date && date.end_date.slice(0, 10) !== (date.start_date ?? '').slice(0, 10) ? formatCalendarDay(date.end_date) : null

  return [start, end ? `حتى ${end}` : null, time].filter(Boolean).join(' · ')
}

/**
 * «جارية الآن» / «قادمة» / «منتهية» / «موعد غير محدد» from the server's schedule fields re-read on this clock (programSchedule); null
 * with an older API (no schedule fields: the date line alone speaks).
 */
export function materialScheduleLabel(item: Pick<MaterialItem, 'schedule_status'> & object, nowMs: number): string | null {
  if (!item.schedule_status) return null
  return PROGRAM_SCHEDULE_LABEL_AR[resolveProgramSchedule(item, nowMs).status]
}

/** Token classes of the registration-state chip (text never relies on colour alone: the label says it). */
export function registrationTone(state: RegistrationState): string {
  if (state === 'open') return 'border-emerald-200 bg-emerald-50 text-emerald-800'
  if (state === 'closed') return 'border-accent-200 bg-accent-50 text-accent-800'

  return 'border-slate-200 bg-slate-50 text-slate-600'
}

/** `0.4567` → «45.7%»; null (no registrations) → «—». */
export function formatRate(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || !Number.isFinite(Number(rate))) return '—'

  return formatEnglishPercent(Number(rate) * 100, 1)
}

/** Whether new links can be made for this item (a public registration page exists). */
export function linksAvailable(item: Pick<MaterialItem, 'registration' | 'can_have_links'>): boolean {
  return item.can_have_links && item.registration?.state !== 'none'
}

const UNPUBLISHED = new Set(['draft', 'pending', 'pending_review', 'unpublished', 'archived'])

/**
 * The button next to the cover: the visitor page itself when the item is published with a public page («عرض صفحة الزائر»), else the
 * protected preview of what a visitor would see («معاينة صفحة الزائر»). Both open in a new tab.
 */
export function visitorPageAction(item: Pick<MaterialItem, 'type' | 'id' | 'status' | 'public_page_url' | 'preview_available'>):
  | { kind: 'public' | 'preview'; href: string; label: string }
  | null {
  const published = !UNPUBLISHED.has((item.status ?? '').toLowerCase())
  if (item.public_page_url && published) return { kind: 'public', href: item.public_page_url, label: 'عرض صفحة الزائر' }
  if (item.preview_available) return { kind: 'preview', href: materialPreviewHref(item.type, item.id), label: 'معاينة صفحة الزائر' }
  return null
}
