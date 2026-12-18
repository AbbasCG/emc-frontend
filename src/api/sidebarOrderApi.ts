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

/** An Arabic message for a failed save/restore (403 not eligible, 422 validation, anything else). */
export function sidebarOrderErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const status = error.response?.status
    const body = asRecord(error.response?.data) ?? {}
    if (status === 403) return 'لا يمكن تخصيص ترتيب القائمة لهذا الحساب.'
    if (status === 422) {
      const errors = asRecord(body.errors)
      const first = errors ? Object.values(errors).flat().find((m) => typeof m === 'string') : undefined
      return typeof first === 'string' && first !== '' ? first : 'تعذّر حفظ الترتيب: القائمة المرسلة غير صالحة.'
    }
  }
  return 'تعذّر الاتصال بالخادم. حاول مرة أخرى.'
}
