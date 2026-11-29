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

export type AmbassadorProfile = {
  name: string
  title: string
  ambassador_number: string | null
  status: AmbassadorOwnStatus
  status_label: string
  /** Only an ACTIVE ambassador may use the actions meant for active ambassadors (changing the photo here). */
  is_active: boolean
  photo_url: string | null
  university: string | null
  faculty: string | null
  major: string | null
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function str(v: unknown): string | null {
  if (v == null) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

export function parseOwnStatus(v: unknown): AmbassadorOwnStatus {
  return v === 'paused' || v === 'former' ? v : 'active'
}

export function normalizeAmbassadorProfile(raw: unknown): AmbassadorProfile | null {
  if (!isRec(raw)) return null
  const status = parseOwnStatus(raw.status)

  return {
    name: str(raw.name) ?? '',
    title: str(raw.title) ?? 'سفير مركز EMC',
    ambassador_number: str(raw.ambassador_number),
    status,
    status_label: str(raw.status_label) ?? AMBASSADOR_OWN_STATUS_LABELS[status],
    is_active: raw.is_active === true || status === 'active',
    photo_url: str(raw.photo_url),
    university: str(raw.university),
    faculty: str(raw.faculty),
    major: str(raw.major),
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
