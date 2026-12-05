// ── User timezone helpers (program journey) ─────────────────────────────────
// Schedules are stored in UTC and authored in Europe/Amsterdam; each participant sees them in THEIR zone.
// Everything here uses Intl only (no date library), Gregorian calendar, Latin digits and a 24h clock.
// NEVER use a bare 'ar-SA' locale: it switches to the Hijri calendar and Arabic-Indic digits.

export const ARABIC_GREGORIAN_LOCALE = 'ar-SA-u-ca-gregory-nu-latn'
export const SCHEDULE_TIMEZONE = 'Europe/Amsterdam'

/** Used when the runtime cannot enumerate zones (older engines) — always includes the zones EMC audiences live in. */
export const FALLBACK_TIMEZONES: readonly string[] = [
  'Asia/Riyadh',
  'Asia/Dubai',
  'Asia/Kuwait',
  'Asia/Qatar',
  'Asia/Bahrain',
  'Asia/Muscat',
  'Asia/Baghdad',
  'Asia/Amman',
  'Asia/Beirut',
  'Asia/Damascus',
  'Asia/Aden',
  'Asia/Jerusalem',
  'Asia/Istanbul',
  'Asia/Tehran',
  'Asia/Karachi',
  'Asia/Kolkata',
  'Asia/Dhaka',
  'Asia/Jakarta',
  'Asia/Kuala_Lumpur',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Africa/Cairo',
  'Africa/Khartoum',
  'Africa/Tripoli',
  'Africa/Tunis',
  'Africa/Algiers',
  'Africa/Casablanca',
  'Africa/Nairobi',
  'Africa/Lagos',
  'Africa/Johannesburg',
  'Europe/Amsterdam',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Istanbul',
  'Europe/Moscow',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'Australia/Sydney',
  'Pacific/Auckland',
  'UTC',
]

/** Arabic names for the zones most participants use; any other zone shows its IANA id. */
const AR_LABELS: Record<string, string> = {
  'Asia/Riyadh': 'توقيت الرياض',
  'Asia/Dubai': 'توقيت دبي',
  'Asia/Kuwait': 'توقيت الكويت',
  'Asia/Qatar': 'توقيت قطر',
  'Asia/Bahrain': 'توقيت البحرين',
  'Asia/Muscat': 'توقيت مسقط',
  'Asia/Baghdad': 'توقيت بغداد',
  'Asia/Amman': 'توقيت عمّان',
  'Asia/Beirut': 'توقيت بيروت',
  'Asia/Damascus': 'توقيت دمشق',
  'Asia/Aden': 'توقيت اليمن',
  'Asia/Jerusalem': 'توقيت القدس',
  'Asia/Istanbul': 'توقيت إسطنبول',
  'Europe/Istanbul': 'توقيت إسطنبول',
  'Africa/Cairo': 'توقيت القاهرة',
  'Africa/Khartoum': 'توقيت الخرطوم',
  'Africa/Tripoli': 'توقيت طرابلس',
  'Africa/Tunis': 'توقيت تونس',
  'Africa/Algiers': 'توقيت الجزائر',
  'Africa/Casablanca': 'توقيت المغرب',
  'Europe/Amsterdam': 'توقيت هولندا',
  'Europe/London': 'توقيت لندن',
  'Europe/Paris': 'توقيت باريس',
  'Europe/Berlin': 'توقيت برلين',
  'America/New_York': 'توقيت نيويورك',
  'America/Los_Angeles': 'توقيت لوس أنجلوس',
  UTC: 'التوقيت العالمي (UTC)',
}

/** True when the runtime knows `id` as an IANA zone. */
export function isValidTimezone(id: unknown): id is string {
  if (typeof id !== 'string') return false
  const value = id.trim()
  if (value === '' || value.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })

    return true
  } catch {
    return false
  }
}

/** The browser's own zone, or null when it is unavailable or not a valid IANA id. */
export function detectBrowserTimezone(): string | null {
  try {
    const id = new Intl.DateTimeFormat().resolvedOptions().timeZone

    return isValidTimezone(id) ? id : null
  } catch {
    return null
  }
}

type IntlWithSupportedValues = typeof Intl & { supportedValuesOf?: (key: string) => string[] }

/** Every selectable zone (sorted, UTC always present, the browser's own zone always present). */
export function listTimezones(): string[] {
  let all: string[] = []
  try {
    const fn = (Intl as IntlWithSupportedValues).supportedValuesOf
    if (typeof fn === 'function') all = fn.call(Intl, 'timeZone').filter(isValidTimezone)
  } catch {
    all = []
  }
  if (all.length === 0) all = FALLBACK_TIMEZONES.filter(isValidTimezone)

  const set = new Set(all)
  set.add('UTC')
  const browser = detectBrowserTimezone()
  if (browser) set.add(browser)

  return [...set].sort((a, b) => a.localeCompare(b))
}

/** «توقيت الرياض» for a known zone, otherwise the IANA id itself. */
export function timezoneLabelAr(id: string | null | undefined): string {
  if (!id) return ''

  return AR_LABELS[id] ?? id
}

/** «توقيت الرياض (Asia/Riyadh)» — the id is kept next to a known label so the choice is unambiguous. */
export function timezoneOptionLabel(id: string): string {
  const label = AR_LABELS[id]

  return label ? `${label} (${id})` : id
}

export type ZonedMoment = {
  timezone: string
  /** «الأحد» */
  dayName: string
  /** «20 ديسمبر 2026» (Gregorian, Latin digits) */
  dateLabel: string
  /** «YYYY-MM-DD» in that zone: compare two zones to know whether the calendar day differs. */
  dateKey: string
  /** «HH:mm» (24h) */
  startLabel: string
  /** Present only when an end instant was given. */
  endLabel: string | null
  /** The end falls on a later calendar day than the start, in that zone. */
  endsNextDay: boolean
}

function parseInstant(value: string | Date): Date | null {
  const d = value instanceof Date ? value : new Date(value)

  return Number.isNaN(d.getTime()) ? null : d
}

function dateKeyIn(d: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA-u-nu-latn', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d)
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? ''

  return `${pick('year')}-${pick('month')}-${pick('day')}`
}

function timeIn(d: Date, timezone: string): string {
  return new Intl.DateTimeFormat(ARABIC_GREGORIAN_LOCALE, { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)
}

/**
 * Pure formatter: an instant (ISO UTC string or Date) as seen in `timezone`. Returns null for an unparsable instant or an invalid zone,
 * so a caller never renders a wrong time silently.
 */
export function formatInZone(isoUtc: string | Date, timezone: string, isoEndUtc?: string | Date | null): ZonedMoment | null {
  const start = parseInstant(isoUtc)
  if (!start || !isValidTimezone(timezone)) return null
  const end = isoEndUtc ? parseInstant(isoEndUtc) : null

  const dayName = new Intl.DateTimeFormat(ARABIC_GREGORIAN_LOCALE, { timeZone: timezone, weekday: 'long' }).format(start)
  const dateLabel = new Intl.DateTimeFormat(ARABIC_GREGORIAN_LOCALE, { timeZone: timezone, day: 'numeric', month: 'long', year: 'numeric' }).format(start)
  const dateKey = dateKeyIn(start, timezone)

  return {
    timezone,
    dayName,
    dateLabel,
    dateKey,
    startLabel: timeIn(start, timezone),
    endLabel: end ? timeIn(end, timezone) : null,
    endsNextDay: end ? dateKeyIn(end, timezone) > dateKey : false,
  }
}
