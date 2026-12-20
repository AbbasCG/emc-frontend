import type { AmbassadorApplicationFormData } from '@/api/ambassadorApplicationApi'
import { toHttpUrl } from '@/utils/safeUrl'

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

// Spaces (incl. no-break), the direction marks a phone keyboard or a paste can slip in, brackets, dots and every dash.
const PHONE_SEPARATORS = /[\s\u00A0\u200E\u200F\u202A-\u202E\u2066-\u2069().\-\u2010-\u2015\u2212]/g

/** "+967 781-681 290" → "+967781681290". A leading + stays; anything else is left for the check to report. */
export function normalizePhone(raw: string): string {
  return latinDigits(raw).replace(PHONE_SEPARATORS, '').trim()
}

export type SocialField = 'social_instagram' | 'social_linkedin' | 'social_facebook' | 'social_tiktok' | 'social_github'

export const SOCIAL_FIELDS: readonly SocialField[] = [
  'social_instagram',
  'social_linkedin',
  'social_facebook',
  'social_tiktok',
  'social_github',
]

/** Where a bare user name is appended, per platform. */
export const SOCIAL_PROFILE_BASE: Readonly<Record<SocialField, string>> = {
  social_instagram: 'https://instagram.com/',
  social_linkedin: 'https://www.linkedin.com/in/',
  social_facebook: 'https://www.facebook.com/',
  social_tiktok: 'https://www.tiktok.com/@',
  social_github: 'https://github.com/',
}

const SOCIAL_DOMAINS: Readonly<Record<SocialField, RegExp>> = {
  social_instagram: /(^|\.)(instagram\.com|instagr\.am)(\/|$)/i,
  social_linkedin: /(^|\.)(linkedin\.com|lnkd\.in)(\/|$)/i,
  social_facebook: /(^|\.)(facebook\.com|fb\.com|fb\.me)(\/|$)/i,
  social_tiktok: /(^|\.)(tiktok\.com)(\/|$)/i,
  social_github: /(^|\.)(github\.com)(\/|$)/i,
}

const HTTP_SCHEME = /^https?:\/\//i
const USER_NAME = /^[A-Za-z0-9._-]{1,100}$/

/** A site address without a scheme gets https://; anything that is not an address is returned trimmed, for the check to report. */
export function normalizeWebsite(raw: string): string {
  const text = raw.trim()
  if (!text) return ''
  if (HTTP_SCHEME.test(text)) return text

  return toHttpUrl(text) ?? text
}

/**
 * "@name" or "name" → the full profile address of that platform; "instagram.com/name" → "https://instagram.com/name";
 * a full address stays as it is.
 */
export function normalizeSocial(field: SocialField, raw: string): string {
  const text = raw.trim()
  if (!text) return ''
  if (HTTP_SCHEME.test(text)) return text

  const withoutAt = text.startsWith('@') ? text.slice(1) : text
  const looksLikeAddress = text.includes('/') || SOCIAL_DOMAINS[field].test(text.replace(/^www\./i, ''))
  if (!text.startsWith('@') && looksLikeAddress) return toHttpUrl(text) ?? text

  if (USER_NAME.test(withoutAt)) return `${SOCIAL_PROFILE_BASE[field]}${withoutAt}`

  return text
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
