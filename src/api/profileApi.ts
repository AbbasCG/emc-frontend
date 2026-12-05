import axios from 'axios'
import apiClient from './axios'
import type { User } from '@/types'
import { unwrapData } from '@/api/unwrap'
import { extractUserRecord, normalizeAuthUser } from '@/utils/userIdentity'

/** Profile sections use dash placeholders for empty fields (Arabic UI). */
export function normalizeProfilePayload(payload: unknown): User {
  const rec = extractUserRecord(payload)
  const u = normalizeAuthUser(rec ?? payload)
  return {
    ...u,
    name: u.name.trim() === '' ? '—' : u.name,
    email: u.email.trim() === '' ? '—' : u.email,
  }
}

/** Canonical order: Laravel API `/user`, then `/me`, then existing app `/auth/me`. */
const PROFILE_GET_PATHS = ['/profile', '/user', '/me', '/auth/me'] as const

export async function fetchProfileUser(): Promise<User> {
  let last: unknown
  for (const path of PROFILE_GET_PATHS) {
    try {
      const res = await apiClient.get<unknown>(path, { skipErrorToast: true })
      return normalizeProfilePayload(res.data)
    } catch (e) {
      last = e
    }
  }
  throw last ?? new Error('PROFILE_FETCH_FAILED')
}

export type ProfileWritePayload = {
  name?: string
  email?: string
  phone?: string | null
  city?: string | null
  country?: string | null
  instructor_bio?: string | null
}

async function unwrapUserEnvelope(resData: unknown): Promise<User> {
  const inner = unwrapData(resData)
  if (inner && typeof inner === 'object' && 'user' in inner) {
    return normalizeAuthUser((inner as { user: unknown }).user)
  }
  return normalizeAuthUser(inner ?? resData)
}

/** Persist profile patch — prefers PATCH then PUT only when PATCH is unsupported. */
export async function updateProfile(patch: ProfileWritePayload): Promise<User> {
  const body = { ...patch }

  async function finalize(resData: unknown): Promise<User> {
    const u = await unwrapUserEnvelope(resData)
    return {
      ...u,
    name: u.name.trim() === '' ? '—' : u.name,
    email: u.email.trim() === '' ? '—' : u.email,
    }
  }

  const silent = { skipErrorToast: true as const }
  try {
    const res = await apiClient.patch<unknown>('/profile', body, silent)
    return finalize(res.data)
  } catch (e: unknown) {
    const status = axios.isAxiosError(e) ? e.response?.status : undefined
    if (status === 404 || status === 405) {
      const res = await apiClient.put<unknown>('/profile', body, silent)
      return finalize(res.data)
    }
    throw e
  }
}

/** Upload avatar — POST multipart; probes common Laravel paths silently. */
export async function uploadProfileAvatar(file: File): Promise<User> {
  const fd = new FormData()
  fd.append('avatar', file)

  const tryPaths = ['/profile/avatar', '/user/avatar', '/me/avatar'] as const

  let lastErr: unknown
  for (const path of tryPaths) {
    try {
      const res = await apiClient.post<unknown>(path, fd, { skipErrorToast: true })
      const u = await unwrapUserEnvelope(res.data)
      return {
        ...u,
    name: u.name.trim() === '' ? '—' : u.name,
    email: u.email.trim() === '' ? '—' : u.email,
      }
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr ?? new Error('AVATAR_UPLOAD_FAILED')
}

/** Remove avatar when backend supports explicit removal. */
export async function deleteProfileAvatar(): Promise<User> {
  const tryPaths = ['/profile/avatar', '/user/avatar'] as const
  let lastErr: unknown
  for (const path of tryPaths) {
    try {
      const res = await apiClient.delete<unknown>(path, { skipErrorToast: true })
      const inner = unwrapData(res.data)
      return normalizeAuthUser(inner ?? res.data)
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr ?? new Error('AVATAR_DELETE_FAILED')
}

/**
 * GDPR / account erasure — caller should clear the session after success. The server needs the CURRENT password, and anonymizes the
 * account (the 7-year financial records stay, without the person's identity).
 */
export async function deleteOwnProfile(password: string): Promise<void> {
  await apiClient.delete('/profile', { data: { password }, skipErrorToast: true })
}

/**
 * «تصدير بياناتي» (GDPR access / portability): downloads a JSON copy of the personal data held about the signed-in person.
 * A POST with the CURRENT password (the copy holds everything about the person, so a stolen session alone must not be enough).
 */
export async function downloadOwnData(password: string): Promise<void> {
  let blob: Blob
  try {
    const res = await apiClient.post<Blob>('/profile/export', { password }, { responseType: 'blob', skipErrorToast: true })
    blob = res.data
  } catch (e) {
    // with responseType 'blob' an error body arrives as a Blob too: read it so the server's own message reaches the person
    if (axios.isAxiosError(e) && e.response?.data instanceof Blob) {
      try {
        e.response.data = JSON.parse(await e.response.data.text())
      } catch {
        /* keep the original error */
      }
    }
    throw e
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `emc-my-data-${new Date().toISOString().slice(0, 10)}.json`
  a.style.display = 'none'
  document.body.appendChild(a)   // Firefox and Safari ignore a click on a detached link
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export type TimezoneSaved = { timezone: string; timezone_confirmed_at: string | null }

/** `PUT /profile/timezone` — the person confirms (or changes) the IANA zone program times are shown in. */
export async function saveProfileTimezone(timezone: string): Promise<TimezoneSaved> {
  const res = await apiClient.put<unknown>('/profile/timezone', { timezone }, { skipErrorToast: true })
  const inner = unwrapData(res.data)
  const rec = (inner && typeof inner === 'object' ? inner : res.data) as { timezone?: unknown; timezone_confirmed_at?: unknown } | null
  const tz = typeof rec?.timezone === 'string' && rec.timezone.trim() !== '' ? rec.timezone : timezone
  const at = typeof rec?.timezone_confirmed_at === 'string' ? rec.timezone_confirmed_at : null

  return { timezone: tz, timezone_confirmed_at: at }
}
