import type { AmbassadorApplicationFormData } from '@/api/ambassadorApplicationApi'

/**
 * What a person types is turned into what the server accepts before it is checked or sent, so a phone written as
 * "+967 781-681-290" or an Instagram written as "@name" is not refused for its format. The page shows the result, and
 * the same function runs again just before sending.
 */

const ARABIC_INDIC = /[\u0660-\u0669]/g
const EASTERN_PERSIAN = /[\u06F0-\u06F9]/g

/** Digits typed on an Arabic or Persian keyboard become 0-9. */
export function latinDigits(value: string): string {
  return value
    .replace(ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(EASTERN_PERSIAN, (d) => String(d.charCodeAt(0) - 0x06f0))
}

/**
 * Invisible characters an RTL copy/paste leaves around phone numbers, e-mails and links (the same set the server strips):
 * Arabic Letter Mark, zero-width space / non-joiner / joiner, LRM/RLM, bidi embeddings, word joiner, bidi isolates, BOM.
 */
const INVISIBLE = /[\u061C\u200B-\u200D\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g

/** Removes the invisible marks, then trims. */
export function stripInvisible(value: string): string {
  return value.replace(INVISIBLE, '').trim()
}

// Spaces (incl. no-break and narrow ones), brackets, dots and every dash / minus sign.
const PHONE_SEPARATORS = /[\s\u00A0\u2007\u202F().\-\u2010-\u2015\u2212]/g

/** "+967 781-681 290" → "+967781681290". A leading + stays; anything else is left for the check to report. */
export function normalizePhone(raw: string): string {
  return stripInvisible(latinDigits(raw)).replace(PHONE_SEPARATORS, '')
}

export type SocialField = 'social_instagram' | 'social_linkedin' | 'social_facebook' | 'social_tiktok' | 'social_github'

export const SOCIAL_FIELDS: readonly SocialField[] = [
  'social_instagram',
  'social_linkedin',
  'social_facebook',
  'social_tiktok',
  'social_github',
]

/** Where a bare user name is appended, per platform (identical to the server). */
export const SOCIAL_PROFILE_BASE: Readonly<Record<SocialField, string>> = {
  social_instagram: 'https://instagram.com/',
  social_linkedin: 'https://linkedin.com/in/',
  social_facebook: 'https://facebook.com/',
  social_tiktok: 'https://tiktok.com/@',
  social_github: 'https://github.com/',
}

/** The hosts that mean «this is already a link» for each platform (identical to the server). */
const SOCIAL_HOSTS: Readonly<Record<SocialField, readonly string[]>> = {
  social_instagram: ['instagram.com', 'instagr.am'],
  social_linkedin: ['linkedin.com', 'lnkd.in'],
  social_facebook: ['facebook.com', 'fb.com', 'fb.me'],
  social_tiktok: ['tiktok.com'],
  social_github: ['github.com'],
}

/** «I have none» typed into an optional social field: never turned into a profile link (the url check then reports it). */
export const NOT_A_HANDLE: ReadonlySet<string> = new Set([
  'none', 'no', 'nope', 'nil', 'null', 'na', 'nan', 'nothing', 'empty', 'non', 'x', 'xx', 'xxx',
])

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i
const HANDLE = /^[A-Za-z0-9._-]{1,100}$/
const HAS_ALNUM = /[A-Za-z0-9]/

/** «example.com/x» → «https://example.com/x». Only a host that contains a dot gets a scheme; anything else stays as typed. */
function withScheme(value: string): string {
  if (!value || HAS_SCHEME.test(value)) return value
  const candidate = value.replace(/^\/+/, '')
  const host = candidate.split(/[/?#]/, 1)[0] ?? ''

  return host.includes('.') ? `https://${candidate}` : value
}

/** A site address without a scheme gets https:// (when its host has a dot); anything else is returned as typed for the check. */
export function normalizeWebsite(raw: string): string {
  return withScheme(stripInvisible(raw))
}

/**
 * "@name" or "name" → the full profile address of that platform; "instagram.com/name" → "https://instagram.com/name";
 * a full address stays as it is. Only ASCII handles with at least one letter or digit, and never a «none / x / null»
 * placeholder, become a profile link: anything else stays as typed so the check reports it. Mirrors the server.
 */
export function normalizeSocial(field: SocialField, raw: string): string {
  const value = stripInvisible(raw)
  if (!value || HAS_SCHEME.test(value)) return value

  const lower = value.toLowerCase()
  const isLink = value.includes('/') || SOCIAL_HOSTS[field].some((host) => lower === host || lower.endsWith(`.${host}`))
  if (isLink) return withScheme(value)

  const handle = value.replace(/^@+/, '')
  const isHandle = HANDLE.test(handle) && HAS_ALNUM.test(handle) && !NOT_A_HANDLE.has(handle.toLowerCase())

  return isHandle ? `${SOCIAL_PROFILE_BASE[field]}${handle}` : value
}

const STRING_KEYS = [
  'email', 'nationality', 'gender', 'date_of_birth', 'country', 'city',
  'university_name', 'university_type', 'faculty', 'major', 'study_year', 'student_number', 'student_status',
  'expected_graduation_date', 'motivation_why', 'contribution_what', 'expected_gain', 'biggest_achievement',
  'biggest_challenge',
] as const satisfies readonly (keyof AmbassadorApplicationFormData)[]

const NUMBER_KEYS = ['followers_count', 'events_attendees_count', 'weekly_hours_available'] as const

function cleanList(values: string[]): string[] {
  return values.map((v) => v.trim()).filter((v) => v.length > 0)
}

/** The form as it will be checked and sent. Pure: returns a new object, the files are kept as they are. */
export function normalizeAmbassadorForm(form: AmbassadorApplicationFormData): AmbassadorApplicationFormData {
  const next: AmbassadorApplicationFormData = { ...form }

  for (const key of STRING_KEYS) next[key] = form[key].trim()
  next.email = stripInvisible(form.email)
  for (const key of NUMBER_KEYS) next[key] = latinDigits(form[key]).trim()

  next.full_name = form.full_name.replace(/\s+/g, ' ').trim()
  next.student_number = latinDigits(form.student_number).trim()
  next.mobile_phone = normalizePhone(form.mobile_phone)
  for (const key of SOCIAL_FIELDS) next[key] = normalizeSocial(key, form[key])
  next.website_url = normalizeWebsite(form.website_url)

  next.interests = cleanList(form.interests)
  next.skills = cleanList(form.skills)
  next.volunteer_experience_types = cleanList(form.volunteer_experience_types)
  next.certifications = cleanList(form.certifications)

  return next
}
