import { formatAmsterdamDMY, formatAmsterdamTime24 } from '@/utils/amsterdamTime'

/** The one sentence every schedule on these pages carries: times are Amsterdam's, whoever is looking. */
export const NL_ZONE_NOTE = 'بتوقيت هولندا (Europe/Amsterdam)'

/** «16/07/2026 14:30» in Amsterdam time (24h, Latin digits). «—» when there is no instant. */
export function nlStamp(iso: string | null | undefined): string {
  if (!iso) return '—'
  const time = formatAmsterdamTime24(iso)

  return time ? `${formatAmsterdamDMY(iso)} ${time}` : '—'
}

/** «16/07/2026»: a date only, for an instant the server rounded to its day (an evaluation comment) so no time of day is implied. */
export function nlDate(iso: string | null | undefined): string {
  return iso ? formatAmsterdamDMY(iso) || '—' : '—'
}

export function formatPercent(value: number | null): string {
  return value === null ? '—' : `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value)}%`
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US').format(value)
}

export const REGISTRATION_STATUS_FALLBACK_AR: Record<string, string> = {
  registered: 'مسجّل',
  pending_payment: 'بانتظار الدفع',
  payment_confirmed: 'مدفوع ومؤكّد',
  cancelled: 'ملغي',
  attended: 'حضر',
  no_show: 'لم يحضر',
  active: 'نشط',
  pending: 'قيد المعالجة',
  completed: 'مكتمل',
}

export function registrationLabel(status: string | null, label?: string | null): string {
  if (label) return label
  if (!status) return '—'

  return REGISTRATION_STATUS_FALLBACK_AR[status] ?? status
}

/** The meeting's own name: its title, or «اللقاء 3». */
export function meetingName(o: { title: string | null; sequence: number }): string {
  return o.title ?? `اللقاء ${o.sequence}`
}

/** A link's `?occurrence=` value as a meeting id, or null when it is missing or not a positive whole number. */
export function parseOccurrenceParam(raw: string | null): number | null {
  if (raw === null || !/^\d+$/.test(raw)) return null
  const n = Number(raw)

  return Number.isSafeInteger(n) && n > 0 ? n : null
}

/**
 * A search key that ignores what Arabic typing varies on: diacritics and tatweel, the alef forms (أ إ آ ٱ → ا), ى → ي, ة → ه, ؤ → و,
 * ئ → ي, Arabic-Indic digits, letter case and extra spaces. «احمد» finds «أحمد»; «فاطمه» finds «فاطمة».
 */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return ''

  return value
    .normalize('NFKC')
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** True when every word of the query appears in one of the texts (name, email…), after normalizeSearchText. An empty query matches. */
export function matchesSearch(query: string, ...texts: Array<string | null | undefined>): boolean {
  const q = normalizeSearchText(query)
  if (q === '') return true
  const hay = texts.map(normalizeSearchText).join(' ')

  return q.split(' ').every((word) => hay.includes(word))
}

/** «مرة واحدة» / «2 مرات»: how many times «انضم الآن» was pressed. */
export function timesLabel(count: number): string {
  return count === 1 ? 'مرة واحدة' : `${formatCount(count)} مرات`
}
