import type { Course } from '../types'
import { formatEuro } from './currency'
import { amsterdamWallClockParts } from './amsterdamTime'
import { courseLocaleOf, formatLocalizedNumber, formatLocalizedPrice, intlLocaleFor } from './courseLocalization'

export const courseImages = [
  'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1532614479-0bd43847d059?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1521737604893-d14cc237f11d?auto=format&fit=crop&w=900&q=80',
]

export { fadeUp } from './motion'

export function extractList<T>(payload: T[] | { data?: T[] }) {
  if (Array.isArray(payload)) return payload
  return Array.isArray(payload.data) ? payload.data : []
}

export function extractItem<T>(payload: T | { data?: T }) {
  return 'data' in Object(payload) ? (payload as { data?: T }).data : (payload as T)
}

/**
 * Price label. With `lang` (the public cards) it is formatted by Intl in the
 * interface language and currency; a missing/non-numeric price returns '' so the
 * caller shows its translated «paid» label. Without `lang` the legacy behaviour is
 * kept byte-for-byte (always-Dutch € format, «مدفوعة» fallback) for the older
 * Arabic-only screens that still call it that way.
 */
export function formatPrice(price: Course['price'], lang?: string | null, currency?: string | null) {
  if (lang) return formatLocalizedPrice(price, lang, currency)
  if (price === null || price === undefined || price === '') return 'مدفوعة'
  const numericPrice = Number(price)
  if (Number.isNaN(numericPrice)) return `${price}`

  return formatEuro(numericPrice, {
    locale: 'nl-NL',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
}

/**
 * The Amsterdam calendar day a program date names ('YYYY-MM-DD'). A date-only value (or a wall-clock date + time without an offset) is
 * that day as written — never `new Date('YYYY-MM-DD')`, which is UTC midnight and shows the previous day to a visitor west of UTC; an
 * instant with an offset is read on the Amsterdam clock.
 */
function programCalendarDay(value: string): string | null {
  const raw = value.trim()
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) && /\d[T ]\d/.test(raw)) return amsterdamWallClockParts(raw)?.date ?? null
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw)
  return m ? m[1]! : null
}

/** A calendar day → an instant inside it (noon UTC), formatted with timeZone UTC: the same day in every browser zone. */
function dayInstant(day: string): Date {
  const [y, mo, d] = day.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, mo - 1, d, 12))
}

export function formatSchedule(
  startDate?: string | null,
  endDate?: string | null,
  lang?: string | null,
  fallbackLabel?: string,
) {
  if (!startDate && !endDate) return fallbackLabel ?? 'المدة تحدد قريباً'

  const formatter = new Intl.DateTimeFormat(lang ? intlLocaleFor(lang) : 'ar', {
    day: 'numeric',
    month: 'short',
    numberingSystem: 'latn',
    timeZone: 'UTC',
  })

  const startDay = startDate ? programCalendarDay(startDate) : null
  const endDay = endDate ? programCalendarDay(endDate) : null
  const start = startDay ? formatter.format(dayInstant(startDay)) : ''
  const end = endDay ? formatter.format(dayInstant(endDay)) : ''

  return [start, end].filter(Boolean).join(' - ')
}

export function formatSingleDate(date?: string | null, lang?: string | null, fallbackLabel?: string) {
  const day = date ? programCalendarDay(date) : null
  if (!day) return fallbackLabel ?? 'يحدد قريباً'

  return new Intl.DateTimeFormat(lang ? intlLocaleFor(lang) : 'ar', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    numberingSystem: 'latn',
    timeZone: 'UTC',
  }).format(dayInstant(day))
}

export function formatDuration(startDate?: string | null, endDate?: string | null, lang?: string | null) {
  if (!startDate || !endDate) return ''
  const startDay = programCalendarDay(startDate)
  const endDay = programCalendarDay(endDate)
  if (!startDay || !endDay) return ''

  // whole Amsterdam calendar days between the two dates (no browser-zone or DST hour drift)
  const diffInDays = Math.max(1, Math.ceil((dayInstant(endDay).getTime() - dayInstant(startDay).getTime()) / 86400000))
  const weeks = Math.max(1, Math.ceil(diffInDays / 7))

  // en/nl: Intl week unit ("2 weeks" / "2 weken"); Arabic keeps its established wording.
  if (lang && courseLocaleOf(lang) !== 'ar') {
    return formatLocalizedNumber(weeks, lang, { style: 'unit', unit: 'week', unitDisplay: 'long' })
  }
  return `${String(weeks)} ${weeks === 1 ? 'أسبوع' : 'أسابيع'}`
}
