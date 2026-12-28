import { courseLocaleOf, formatLocalizedNumber, intlLocaleFor } from './courseLocalization'

const TZ = 'Europe/Amsterdam'

/**
 * Arabic label shown next to workshop times — all times are entered and stored in
 * Netherlands time. Translated surfaces use `t('courseDetailsPage.scheduleLine.reference')`
 * instead; this constant stays for the older Arabic-only screens.
 */
export const WORKSHOP_TZ_LABEL = 'بتوقيت هولندا'
const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

/** Convert Eastern Arabic numerals to Western (1 2 3 …). */
export function toLatinDigits(value: string | number): string {
  return String(value).replace(/[٠-٩]/g, (ch) => String(ARABIC_INDIC_DIGITS.indexOf(ch)))
}

/** Alias for toLatinDigits — always display digits as 0123456789. */
export const toEnglishDigits = toLatinDigits

/** English/Western numerals for counts, stats, and UI metrics. */
export function formatNumberEn(n: number, options?: Intl.NumberFormatOptions): string {
  if (!Number.isFinite(n)) return ''
  return new Intl.NumberFormat('en-US', options).format(n)
}

/** Normalize any API text for public display (Arabic copy, Latin digits). */
export function formatPublicText(raw: unknown): string {
  if (raw == null) return ''
  const s = String(raw).trim()
  return s ? toLatinDigits(s) : ''
}

/** Amsterdam calendar date in the interface language (Gregorian, Latin digits); default Arabic, as before. */
export function formatPublicDate(raw: unknown, lang?: string | null): string {
  if (raw == null || String(raw).trim() === '') return ''
  const d = new Date(String(raw))
  if (Number.isNaN(d.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(lang ? intlLocaleFor(lang) : 'ar', {
      timeZone: TZ,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      numberingSystem: 'latn',
    }).format(d)
  } catch {
    return ''
  }
}

/**
 * Clock time in the interface language. Arabic keeps its 12-hour «3:00 م» form;
 * en-GB/nl-NL read 24-hour («15:00») by their own Intl convention.
 */
export function formatPublicTime(raw: unknown, lang?: string | null): string {
  const s = raw == null ? '' : String(raw).trim()
  if (!s) return ''
  const d = Date.parse(`1970-01-01T${s}`)
  if (!Number.isFinite(d)) return s
  try {
    return new Intl.DateTimeFormat(lang ? intlLocaleFor(lang) : 'ar', {
      hour: 'numeric',
      minute: '2-digit',
      ...(courseLocaleOf(lang) === 'ar' ? { hour12: true } : {}),
      numberingSystem: 'latn',
    }).format(new Date(d))
  } catch {
    return s
  }
}

/**
 * study_time is free text: a bare "15:00" becomes "3:00 م بتوقيت هولندا";
 * anything else ("19:00 - 21:00 بتوقيت هولندا", "مساءً") is shown as-is.
 */
export function formatStudyTime(raw: unknown, lang?: string | null, tzLabel: string = WORKSHOP_TZ_LABEL): string {
  const s = raw == null ? '' : String(raw).trim()
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(s)) return `${formatPublicTime(s, lang)} ${tzLabel}`
  return formatPublicText(s)
}

/** «12 مقعد» / "12 seats" / "1.250 plekken": the count grouped per interface language, the unit already translated by the caller. */
export function formatPublicCount(n: number, unit: string, lang?: string | null): string {
  if (!Number.isFinite(n) || n <= 0) return ''
  const count = lang ? formatLocalizedNumber(Math.round(n), lang) : formatNumberEn(Math.round(n))
  return `${count} ${unit}`
}

function parseTimeToMinutes(raw: unknown): number | null {
  const s = raw == null ? '' : String(raw).trim()
  if (!s) return null
  const match = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/)
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  if (!Number.isFinite(h) || !Number.isFinite(m) || h > 23 || m > 59) return null
  return h * 60 + m
}

/** Returns session length in hours (e.g. 20:00–22:00 => 2). */
export function calculateDurationFromTimeRange(startTime: unknown, endTime: unknown): number | null {
  const startMin = parseTimeToMinutes(startTime)
  const endMin = parseTimeToMinutes(endTime)
  if (startMin == null || endMin == null) return null
  let diffMin = endMin - startMin
  if (diffMin <= 0) diffMin += 24 * 60
  const hours = diffMin / 60
  return hours > 0 && hours <= 24 ? hours : null
}

export function formatSessionDurationArabic(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return ''

  const roundedHalf = Math.round(hours * 2) / 2
  const whole = Math.floor(roundedHalf)
  const hasHalf = Math.abs(roundedHalf - whole - 0.5) < 0.01

  if (roundedHalf === 0.5) return 'نصف ساعة'
  if (roundedHalf === 1 && !hasHalf) return 'ساعة واحدة'
  if (roundedHalf === 2 && !hasHalf) return 'ساعتان'
  if (whole === 1 && hasHalf) return 'ساعة ونصف'
  if (hasHalf && whole > 1) return `${String(whole)} ساعات ونصف`
  if (whole >= 3 && whole <= 10) return `${String(whole)} ساعات`
  if (whole > 10) return `${String(whole)} ساعة`
  return `${String(roundedHalf)} ساعات`
}

export function formatSessionDurationFromRange(startTime: unknown, endTime: unknown): string {
  const hours = calculateDurationFromTimeRange(startTime, endTime)
  if (hours == null) return ''
  return formatSessionDurationArabic(hours)
}

/**
 * Session length in the interface language: Arabic keeps its established wording
 * («ساعتان», «ساعة ونصف»); en/nl use the Intl hour unit ("2 hours" / "2 uur"),
 * with a half hour kept as a fraction (1.5 hours).
 */
export function formatSessionDuration(hours: number, lang?: string | null): string {
  if (!Number.isFinite(hours) || hours <= 0) return ''
  if (courseLocaleOf(lang) === 'ar') return formatSessionDurationArabic(hours)
  const roundedHalf = Math.round(hours * 2) / 2
  return formatLocalizedNumber(roundedHalf, lang, {
    style: 'unit',
    unit: 'hour',
    unitDisplay: 'long',
    maximumFractionDigits: 1,
  })
}

export function formatSessionDurationFromRangeLocalized(
  startTime: unknown,
  endTime: unknown,
  lang?: string | null,
): string {
  const hours = calculateDurationFromTimeRange(startTime, endTime)
  if (hours == null) return ''
  return formatSessionDuration(hours, lang)
}

/** Alias requested by product spec */
export const calculateSessionDuration = calculateDurationFromTimeRange
