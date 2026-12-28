import type { Course, CourseLocalizedText, CourseTranslationLocale } from '@/types'

/**
 * Trilingual program copy (ar / en / nl) for the public cards.
 *
 * The backend will send, per program:
 *   { translations: { ar: { title, short_description, description }, en: {...}, nl: {...} },
 *     language: 'ar' | 'en' | 'nl' }   // language = the language the program is DELIVERED in
 *
 * Everything here is pure and local: the cards already hold the whole `translations`
 * object, so switching the interface language re-resolves title/description from the
 * loaded payload instantly — no API request, no reload.
 *
 * Fallback for every field: selected language → en → ar → the legacy top-level
 * field (`title` / `short_description` / `description`) → any remaining language.
 * Payloads without `translations` (today's single-language rows) therefore render
 * exactly as before, and a half-translated row never shows a blank title.
 */

export type { CourseTranslationLocale }

/** Minimal shape the resolvers need — a full `Course` or a raw payload row both fit. */
export type LocalizableCourse = Pick<Course, 'title' | 'short_description' | 'description' | 'translations'>

/** The `t` of react-i18next, narrowed to what the code-label helpers call. */
export type TranslateFn = (key: string, options?: Record<string, unknown>) => string

const LOCALES: readonly CourseTranslationLocale[] = ['ar', 'en', 'nl']

/**
 * Intl locale per interface language. Arabic pins the Gregorian calendar and Latin
 * digits (the site-wide numeral policy, same tag as `ARABIC_GREGORIAN_LOCALE` in
 * userTimezone) so dates/prices never flip to Hijri or Arabic-Indic digits.
 */
const INTL_LOCALE: Record<CourseTranslationLocale, string> = {
  ar: 'ar-SA-u-ca-gregory-nu-latn',
  en: 'en-GB',
  nl: 'nl-NL',
}

/** Map any language tag ('en-US', 'NL_nl', 'ar-EG') to a supported locale; unknown/absent → null. */
export function normalizeCourseLocale(value: string | null | undefined): CourseTranslationLocale | null {
  if (!value) return null
  const base = value.trim().toLowerCase().split(/[-_]/)[0]
  return (LOCALES as readonly string[]).includes(base ?? '') ? (base as CourseTranslationLocale) : null
}

/** The supported locale for an interface language, defaulting to Arabic (the source/default language). */
export function courseLocaleOf(lang: string | null | undefined): CourseTranslationLocale {
  return normalizeCourseLocale(lang) ?? 'ar'
}

/** BCP-47 tag to hand to Intl for an interface language. */
export function intlLocaleFor(lang: string | null | undefined): string {
  return INTL_LOCALE[courseLocaleOf(lang)]
}

function clean(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const s = value.trim()
  return s === '' ? null : s
}

function translationOf(course: LocalizableCourse, locale: CourseTranslationLocale): CourseLocalizedText | null {
  const raw = (course as { translations?: unknown }).translations
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const entry = (raw as Record<string, unknown>)[locale]
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null
  return entry as CourseLocalizedText
}

/** selected → en → ar, deduplicated. */
function fallbackChain(selected: CourseTranslationLocale): CourseTranslationLocale[] {
  return [...new Set<CourseTranslationLocale>([selected, 'en', 'ar'])]
}

export type LocalizedField = keyof CourseLocalizedText

export type ResolvedCourseText = {
  /** The copy to show ('' when the payload carries nothing usable). */
  text: string
  /** Language the copy actually came from; null = the legacy top-level field (or nothing). */
  locale: CourseTranslationLocale | null
}

/**
 * One field of a program in the interface language:
 * selected → en → ar → legacy top-level field → any remaining language (never blank
 * while some copy exists). Empty/whitespace/non-string values count as missing.
 */
export function resolveLocalizedCourseField(
  course: LocalizableCourse,
  field: LocalizedField,
  lang: string | null | undefined,
): ResolvedCourseText {
  const chain = fallbackChain(courseLocaleOf(lang))
  for (const locale of chain) {
    const text = clean(translationOf(course, locale)?.[field])
    if (text) return { text, locale }
  }
  const legacy = clean(course[field])
  if (legacy) return { text: legacy, locale: null }
  for (const locale of LOCALES) {
    if (chain.includes(locale)) continue
    const text = clean(translationOf(course, locale)?.[field])
    if (text) return { text, locale }
  }
  return { text: '', locale: null }
}

/** Program title in the interface language (see the fallback chain above). */
export function resolveCourseTitle(course: LocalizableCourse, lang: string | null | undefined): ResolvedCourseText {
  return resolveLocalizedCourseField(course, 'title', lang)
}

/**
 * Card description: the short description, else the long one — language first, so a
 * Dutch long description beats an English short one for a Dutch visitor; then the
 * legacy `short_description` / `description`, then any remaining language.
 */
export function resolveCourseDescription(course: LocalizableCourse, lang: string | null | undefined): ResolvedCourseText {
  const chain = fallbackChain(courseLocaleOf(lang))
  for (const locale of chain) {
    const entry = translationOf(course, locale)
    const text = clean(entry?.short_description) ?? clean(entry?.description)
    if (text) return { text, locale }
  }
  const legacy = clean(course.short_description) ?? clean(course.description)
  if (legacy) return { text: legacy, locale: null }
  for (const locale of LOCALES) {
    if (chain.includes(locale)) continue
    const entry = translationOf(course, locale)
    const text = clean(entry?.short_description) ?? clean(entry?.description)
    if (text) return { text, locale }
  }
  return { text: '', locale: null }
}

/** Long description only (detail surfaces), same fallback chain. */
export function resolveCourseLongDescription(course: LocalizableCourse, lang: string | null | undefined): ResolvedCourseText {
  return resolveLocalizedCourseField(course, 'description', lang)
}

/**
 * Every title the payload carries (legacy + all translations), for classification
 * heuristics (workshop/path keywords) that must not change with the interface language.
 */
export function allCourseTitles(course: LocalizableCourse): string {
  const titles = [clean(course.title), ...LOCALES.map((locale) => clean(translationOf(course, locale)?.title))]
  return titles.filter(Boolean).join(' ')
}

// ─── Delivery language badge ─────────────────────────────────────────────────

/** Names the backend may send instead of a code, in any of the three languages. */
const LANGUAGE_NAME_CODES: Record<string, CourseTranslationLocale> = {
  arabic: 'ar',
  العربية: 'ar',
  عربي: 'ar',
  english: 'en',
  الإنجليزية: 'en',
  الانجليزية: 'en',
  إنجليزي: 'en',
  dutch: 'nl',
  nederlands: 'nl',
  الهولندية: 'nl',
  هولندي: 'nl',
}

/** One delivery-language token → its code; null when it is free text we cannot name. */
export function programLanguageCode(value: string | null | undefined): CourseTranslationLocale | null {
  const raw = clean(value)
  if (!raw) return null
  return normalizeCourseLocale(raw) ?? LANGUAGE_NAME_CODES[raw.toLowerCase()] ?? null
}

/**
 * The delivery language(s) named in the INTERFACE language («العربية» / "Arabic" /
 * "Arabisch") via Intl.DisplayNames — no locale keys needed. Accepts a code, a name,
 * or a list ('ar,en', 'ar + en'). Unrecognised free text is shown as the backend sent
 * it; empty → null (no badge).
 */
export function programLanguageLabel(
  value: string | null | undefined,
  lang: string | null | undefined,
): string | null {
  const raw = clean(value)
  if (!raw) return null
  const tokens = raw.split(/[,+/&]|\s+و\s+/).map((token) => token.trim()).filter(Boolean)
  const codes = tokens.map(programLanguageCode)
  if (tokens.length === 0 || codes.some((code) => code === null)) return raw
  const locale = intlLocaleFor(lang)
  try {
    const names = new Intl.DisplayNames([locale], { type: 'language' })
    const labels = [...new Set(codes as CourseTranslationLocale[])].map((code) => names.of(code) ?? code)
    return labels.length > 1 ? new Intl.ListFormat(locale, { type: 'conjunction' }).format(labels) : (labels[0] ?? raw)
  } catch {
    return raw
  }
}

// ─── Code labels (level / status / attendance) ───────────────────────────────

/**
 * Translate a backend CODE through i18n; anything that is not a known code is the
 * backend's own text and is shown as sent (never invent a translation for free text).
 * Codes match case-insensitively with '-'/' ' read as '_'.
 */
export function translateCourseCode(
  raw: string | null | undefined,
  t: TranslateFn,
  keyByCode: Record<string, string>,
): string | null {
  const text = clean(raw)
  if (!text) return null
  const code = text.toLowerCase().replace(/[-\s]+/g, '_')
  const key = keyByCode[code]
  if (!key) return text
  const label = t(key)
  // A missing locale entry echoes the key back; the backend text beats a raw key.
  return label && label !== key ? label : text
}

export const LEVEL_CODE_KEYS: Record<string, string> = {
  beginner: 'courseDetailsPage.levels.beginner',
  intermediate: 'courseDetailsPage.levels.intermediate',
  advanced: 'courseDetailsPage.levels.advanced',
  all: 'home.card.levels.all',
  all_levels: 'home.card.levels.all',
  beginner_to_intermediate: 'home.card.levels.beginnerToInter',
  intermediate_to_advanced: 'home.card.levels.interToAdv',
}

/** Level label: 'beginner' → i18n, 'مبتدئ إلى متوسط' (backend text) → as sent, empty → null. */
export function courseLevelLabel(raw: string | null | undefined, t: TranslateFn): string | null {
  return translateCourseCode(raw, t, LEVEL_CODE_KEYS)
}

export const STATUS_CODE_KEYS: Record<string, string> = {
  upcoming: 'shared.schedule.upcoming',
  live: 'shared.schedule.live',
  ended: 'shared.schedule.ended',
  completed: 'shared.schedule.ended',
  finished: 'shared.schedule.ended',
  unscheduled: 'shared.schedule.unscheduled',
  published: 'shared.status.published',
  active: 'shared.status.published',
  draft: 'shared.status.draft',
  archived: 'shared.status.archived',
  closed: 'courseDetailsPage.sidebar.statusClosed',
  full: 'courseDetailsPage.sidebar.statusFull',
}

/** Status label: 'live'/'published'/… → i18n, backend text → as sent, empty → null. */
export function courseStatusLabel(raw: string | null | undefined, t: TranslateFn): string | null {
  return translateCourseCode(raw, t, STATUS_CODE_KEYS)
}

export type CourseDeliveryKind = 'online' | 'onsite' | 'hybrid'

const DELIVERY_CODE_KINDS: Record<string, CourseDeliveryKind> = {
  online: 'online',
  remote: 'online',
  virtual: 'online',
  distance: 'online',
  offline: 'onsite',
  onsite: 'onsite',
  on_site: 'onsite',
  in_person: 'onsite',
  attendance: 'onsite',
  presence: 'onsite',
  hybrid: 'hybrid',
  blended: 'hybrid',
  mixed: 'hybrid',
}

/** The attendance fields a card row may carry, in the order they are trusted. */
export type DeliveryLike = {
  delivery_type?: string | null
  location_type?: string | null
  session_format?: string | null
  is_online?: boolean | number | string | null
}

function flagValue(value: DeliveryLike['is_online']): boolean | null {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase()
    if (s === '1' || s === 'true') return true
    if (s === '0' || s === 'false') return false
  }
  return null
}

function deliveryCodeOf(raw: string | null | undefined): CourseDeliveryKind | null {
  const text = clean(raw)
  if (!text) return null
  return DELIVERY_CODE_KINDS[text.toLowerCase().replace(/[-\s]+/g, '_')] ?? null
}

/**
 * Attendance kind from the row's codes (`delivery_type` / `location_type` /
 * `session_format` when it holds a code), else the `is_online` flag. The flag is
 * read strictly: the string '0' is offline (Boolean('0') would lie).
 */
export function resolveCourseDeliveryKind(course: DeliveryLike): CourseDeliveryKind | null {
  for (const raw of [course.delivery_type, course.location_type, course.session_format]) {
    const kind = deliveryCodeOf(raw)
    if (kind) return kind
  }
  const online = flagValue(course.is_online)
  return online === null ? null : online ? 'online' : 'onsite'
}

export type DeliveryLabelKeys = { online: string; onsite: string; hybrid: string }

const DEFAULT_DELIVERY_KEYS: DeliveryLabelKeys = {
  online: 'home.card.online',
  onsite: 'home.card.onsite',
  hybrid: 'coursesPage.deliveryHybrid',
}

/**
 * Attendance label in the interface language. A code (or the is_online flag) goes
 * through i18n; free backend text (e.g. a session_format sentence) is shown as sent
 * when no code/flag decides it. Nothing known → null.
 */
export function courseDeliveryLabel(
  course: DeliveryLike,
  t: TranslateFn,
  keys: DeliveryLabelKeys = DEFAULT_DELIVERY_KEYS,
): string | null {
  const kind = resolveCourseDeliveryKind(course)
  if (kind) {
    const key = keys[kind]
    const label = t(key)
    if (label && label !== key) return label
  }
  return clean(course.session_format) ?? clean(course.delivery_type) ?? clean(course.location_type)
}

// ─── Intl formatting (price / numbers) ───────────────────────────────────────

/** A number in the interface language (grouping/decimals per locale, Latin digits in Arabic). */
export function formatLocalizedNumber(
  value: number,
  lang: string | null | undefined,
  options?: Intl.NumberFormatOptions,
): string {
  if (!Number.isFinite(value)) return ''
  try {
    return new Intl.NumberFormat(intlLocaleFor(lang), options).format(value)
  } catch {
    return String(value)
  }
}

function coerceAmount(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/**
 * Whole-unit price in the interface language («1,250 €» ar / "€1,250" en / "€ 1.250" nl)
 * instead of the old always-Dutch format. Currency is the row's ISO code when valid,
 * else EUR. Missing/non-numeric price → '' (the card shows its translated «paid» label).
 */
export function formatLocalizedPrice(
  price: number | string | null | undefined,
  lang: string | null | undefined,
  currency?: string | null,
): string {
  const amount = coerceAmount(price)
  if (amount === null) return ''
  const code = clean(currency)?.toUpperCase()
  try {
    return new Intl.NumberFormat(intlLocaleFor(lang), {
      style: 'currency',
      currency: code && /^[A-Z]{3}$/.test(code) ? code : 'EUR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount)
  } catch {
    return formatLocalizedNumber(amount, lang, { maximumFractionDigits: 0 })
  }
}
