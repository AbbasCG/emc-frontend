import axios from 'axios'
import apiClient from './axios'
import { unwrapData } from './unwrap'

/**
 * The signed-in user's EMAIL preferences. The backend returns only the types this account can receive (by role, permission and
 * targeting rule; the filtering and the validation of a save are the server's), each with the person's choice, the central setting and the
 * effective state with its source: the same decision the sender makes (App\Services\EmailDeliveryPolicy).
 */

/** follow = follow the central setting (nothing saved), enabled / disabled = the person's own choice. */
export type EmailPreferenceMode = 'follow' | 'enabled' | 'disabled'

export const EMAIL_MODES: EmailPreferenceMode[] = ['follow', 'enabled', 'disabled']

export const EMAIL_MODE_LABELS: Record<EmailPreferenceMode, string> = {
  follow: 'اتباع الإعداد المركزي',
  enabled: 'مفعّل',
  disabled: 'متوقف',
}

export type EmailEffectiveSource =
  | 'not_eligible' | 'central_paused' | 'mandatory' | 'guest'
  | 'user_enabled' | 'user_disabled' | 'central_default_on' | 'central_default_off'

export interface EmailPreferenceType {
  key: string
  label: string
  description: string
  category: string
  /** What the person saved (follow when nothing is saved). */
  preference: EmailPreferenceMode
  /** A choice saved before this page existed: kept exactly as it was. */
  legacy: boolean
  central: { default_enabled: boolean; paused: boolean }
  effective: { enabled: boolean; source: EmailEffectiveSource; source_label: string }
}

export type EmailPreferenceChanges = Record<string, EmailPreferenceMode>

const silent = { skipErrorToast: true as const }

function typesOf(payload: unknown): EmailPreferenceType[] {
  const data = unwrapData<{ types?: EmailPreferenceType[] }>(payload)
  return Array.isArray(data?.types) ? data.types : []
}

/** The backend's Arabic message for a failed request, or a generic one. */
export function emailPreferenceErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    if (!err.response) return 'تعذّر الاتصال بالخادم. تحقّق من الاتصال وحاول مرة أخرى.'
    const msg = (err.response.data as { message?: unknown } | undefined)?.message
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}

export async function fetchEmailPreferences(): Promise<EmailPreferenceType[]> {
  const res = await apiClient.get<unknown>('/notifications/email-preferences', silent)
  return typesOf(res.data)
}

export async function saveEmailPreferences(changes: EmailPreferenceChanges): Promise<EmailPreferenceType[]> {
  const res = await apiClient.put<unknown>('/notifications/email-preferences', { preferences: changes }, silent)
  return typesOf(res.data)
}
