import { isAxiosError } from 'axios'
import apiClient from './axios'
import { unwrapData } from './unwrap'

/**
 * The signed-in account's personal sidebar order (own account only: there is no user id in the URL).
 *
 *   GET    /auth/me/sidebar-order  → { eligible, order, customized, updated_at }
 *   PUT    /auth/me/sidebar-order  { order: string[] }  (403 sidebar_order_not_eligible, 422 validation)
 *   DELETE /auth/me/sidebar-order  → restore the system default
 *
 * `order` is a flat list of stable page ids (utils/sidebarPageIds). Whether the account may customise its menu at all is
 * the server's decision (`eligible`); the frontend never re-derives it.
 */

const silent = { skipErrorToast: true as const }

export type SidebarOrderState = {
  eligible: boolean
  order: string[]
  customized: boolean
  updatedAt: string | null
}

export const EMPTY_SIDEBAR_ORDER: SidebarOrderState = { eligible: false, order: [], customized: false, updatedAt: null }

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function asIdList(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  for (const x of v) {
    const id = typeof x === 'string' ? x.trim() : ''
    if (id && !out.includes(id)) out.push(id)
  }
  return out
}

export function normalizeSidebarOrder(payload: unknown): SidebarOrderState {
  const d = asRecord(unwrapData<unknown>(payload)) ?? {}
  const updated = d.updated_at ?? d.updatedAt

  return {
    eligible: d.eligible === true,
    order: asIdList(d.order),
    customized: d.customized === true,
    updatedAt: typeof updated === 'string' && updated !== '' ? updated : null,
  }
}

export async function getSidebarOrder(): Promise<SidebarOrderState> {
  const res = await apiClient.get<unknown>('/auth/me/sidebar-order', silent)
  return normalizeSidebarOrder(res.data)
}

export async function saveSidebarOrder(order: string[]): Promise<SidebarOrderState> {
  const res = await apiClient.put<unknown>('/auth/me/sidebar-order', { order }, silent)
  return normalizeSidebarOrder(res.data)
}

export async function resetSidebarOrder(): Promise<SidebarOrderState> {
  const res = await apiClient.delete<unknown>('/auth/me/sidebar-order', silent)
  return normalizeSidebarOrder(res.data)
}

export const SIDEBAR_ORDER_MESSAGES = {
  network: 'تعذّر الاتصال بالخادم. حاول مرة أخرى.',
  sessionChanged: 'انتهت الجلسة أو تغيّرت. حدّث الصفحة، وإن تكرر ذلك فسجّل الدخول من جديد ثم أعد المحاولة.',
  unauthenticated: 'انتهت جلستك. سجّل الدخول من جديد ثم أعد المحاولة.',
  impersonating: 'لا يمكن تغيير ترتيب القائمة أثناء الدخول بحساب مستخدم آخر.',
  notEligible: 'لا يمكن حفظ الترتيب لهذا الحساب.',
  tooManyRequests: 'محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.',
  invalid: 'تعذّر حفظ الترتيب: القائمة المرسلة غير صالحة.',
  server: 'حدث خطأ في الخادم. حاول مرة أخرى بعد قليل.',
  unknown: 'تعذّر إتمام الطلب. حاول مرة أخرى.',
} as const

/**
 * The one Arabic message for a failed save («حفظ الترتيب») or restore («استعادة الترتيب الافتراضي»), by HTTP status:
 * 419 (CSRF token / session changed — axios does not retry it for a signed-in user), 401, 403 (impersonation or not
 * eligible), 429, 422 (the server's first field message), 5xx. Only a request that got NO response is a connection failure.
 */
export function sidebarOrderErrorMessage(error: unknown): string {
  if (!isAxiosError(error)) return SIDEBAR_ORDER_MESSAGES.unknown
  const response = error.response
  if (!response) return SIDEBAR_ORDER_MESSAGES.network

  const body = asRecord(response.data) ?? {}
  switch (response.status) {
    case 419:
      return SIDEBAR_ORDER_MESSAGES.sessionChanged
    case 401:
      return SIDEBAR_ORDER_MESSAGES.unauthenticated
    case 403:
      return body.code === 'impersonation_forbidden' ? SIDEBAR_ORDER_MESSAGES.impersonating : SIDEBAR_ORDER_MESSAGES.notEligible
    case 429:
      return SIDEBAR_ORDER_MESSAGES.tooManyRequests
    case 422: {
      const errors = asRecord(body.errors)
      const first = errors ? Object.values(errors).flat().find((m) => typeof m === 'string' && m !== '') : undefined
      return typeof first === 'string' ? first : SIDEBAR_ORDER_MESSAGES.invalid
    }
  }
  return response.status >= 500 ? SIDEBAR_ORDER_MESSAGES.server : SIDEBAR_ORDER_MESSAGES.unknown
}
