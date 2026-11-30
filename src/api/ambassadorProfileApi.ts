import apiClient from '@/api/axios'
import { unwrapData } from '@/api/unwrap'

/**
 * «ملف السفير» — the signed-in account's OWN ambassador profile.
 *
 * No id of any kind is sent: the server finds the record through the authenticated account, so there is nothing here to tamper with
 * (and nothing to pass). A 404 means the account is not linked to an ambassador record.
 */

/** The ambassador's own status — separate from the application's workflow status and from the account's is_active. */
export type AmbassadorOwnStatus = 'active' | 'paused' | 'former'

export const AMBASSADOR_OWN_STATUS_LABELS: Record<AmbassadorOwnStatus, string> = {
  active: 'نشط',
  paused: 'متوقف',
  former: 'لم يعد سفيرًا',
}

export const AMBASSADOR_OWN_STATUSES: AmbassadorOwnStatus[] = ['active', 'paused', 'former']

/** What the profile page can show: the three known statuses, or `unknown` for anything the server sends that this app does not know. */
export type AmbassadorProfileStatus = AmbassadorOwnStatus | 'unknown'

export type AmbassadorProfile = {
  name: string
  title: string
  ambassador_number: string | null
  status: AmbassadorProfileStatus
  status_label: string
  /** Only an ACTIVE ambassador may use the actions meant for active ambassadors (changing the photo here). */
  is_active: boolean
  photo_url: string | null
  university: string | null
  faculty: string | null
  major: string | null
  /** When the application was approved (null when the server has no date). */
  approved_at: string | null
  study_year: string | null
  country: string | null
  city: string | null
  /** The signed-in account's own email (this is the caller's own profile). */
  account_email: string | null
  /** The account was activated: its role is «سفير» and the profile is on. */
  account_activated: boolean
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function str(v: unknown): string | null {
  if (v == null) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

/** The known status, or `null` for anything else: an unknown value is never read as «active». */
export function parseOwnStatus(v: unknown): AmbassadorOwnStatus | null {
  return v === 'active' || v === 'paused' || v === 'former' ? v : null
}

export function normalizeAmbassadorProfile(raw: unknown): AmbassadorProfile | null {
  if (!isRec(raw)) return null
  const status: AmbassadorProfileStatus = parseOwnStatus(raw.status) ?? 'unknown'

  return {
    name: str(raw.name) ?? '',
    title: str(raw.title) ?? 'سفير مركز EMC',
    ambassador_number: str(raw.ambassador_number),
    status,
    status_label: str(raw.status_label) ?? (status === 'unknown' ? 'غير معروفة' : AMBASSADOR_OWN_STATUS_LABELS[status]),
    // Only a status the app KNOWS to be active enables the active-only actions; the server decides again on every request.
    is_active: status === 'active' && raw.is_active !== false,
    photo_url: str(raw.photo_url),
    university: str(raw.university),
    faculty: str(raw.faculty),
    major: str(raw.major),
    approved_at: str(raw.approved_at),
    study_year: str(raw.study_year),
    country: str(raw.country),
    city: str(raw.city),
    account_email: str(raw.account_email),
    account_activated: raw.account_activated === true,
  }
}

/** `null` when the account has no ambassador record (HTTP 404); any other failure is thrown. */
export async function fetchAmbassadorProfile(): Promise<AmbassadorProfile | null> {
  try {
    const res = await apiClient.get<unknown>('/ambassador/profile', { skipErrorToast: true } as Record<string, unknown>)
    return normalizeAmbassadorProfile(unwrapData<unknown>(res.data))
  } catch (e) {
    const status = (e as { response?: { status?: number } })?.response?.status
    if (status === 404) return null
    throw e
  }
}

/** Replaces the ambassador's own photo. The file type and size are validated again by the server. */
export async function uploadAmbassadorPhoto(file: File): Promise<AmbassadorProfile> {
  const body = new FormData()
  body.append('avatar', file)

  const res = await apiClient.post<unknown>('/ambassador/profile/photo', body, { skipErrorToast: true } as Record<string, unknown>)
  const profile = normalizeAmbassadorProfile(unwrapData<unknown>(res.data))
  if (!profile) throw new Error('تعذّر قراءة ملف السفير بعد حفظ الصورة.')

  return profile
}
