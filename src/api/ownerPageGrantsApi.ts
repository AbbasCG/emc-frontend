import apiClient from './axios'
import { unwrapData } from './unwrap'
import { getApiErrorMessage } from './apiErrors'
import type { PageAccessCategoryKey, PageAccessRiskLevel } from './pageAccessCatalogApi'

/**
 * PLATFORM OWNER ONLY — grant or withdraw ANY page (protected ones included) to a role, a department audience or a user.
 *
 * Every endpoint here answers 403 to anybody but the platform owner, and the UI only offers these tools when the editor payload
 * says `can_owner_grant: true`. The rules (what is never grantable, what needs a server change, which permission travels with a
 * page) all live in the backend; this module only carries them.
 *
 * Every grant is sent with `confirm: true` and a reason, and is written to the activity log by the backend.
 */

const silent = { skipErrorToast: true as const }

export type OwnerGrantSubjectType = 'role' | 'department' | 'user'
export type OwnerGrantAudience = 'member' | 'leader'
export type OwnerGrantState = 'allow' | 'deny'
export type OwnerServerChangeReason = 'role_list' | 'server_rule'

export type OwnerGrant = {
  pageKey: string
  labelAr: string
  /** Department grants only; null for a role or a user. */
  audience: OwnerGrantAudience | null
  state: OwnerGrantState
  requiredPermission: string | null
  /** The required permission is a write / approve key, effective platform-wide (not only on this page). */
  permissionIsWrite: boolean
  /** The page opens through its permission alone. */
  permissionHolder: boolean
  /** False once the page became ungrantable (server gate, never-open list): the row grants nothing until it is revoked. */
  effective: boolean
  /** Null for viewers who are neither the platform owner nor super_admin. */
  reason: string | null
  grantedAt: string | null
}

export type OwnerCatalogPage = {
  key: string
  labelAr: string
  category: PageAccessCategoryKey
  categoryLabelAr: string
  riskLevel: PageAccessRiskLevel
  protected: boolean
  permissionHolder: boolean
  requiredPermission: string | null
  /** Granting it needs `confirm_write_permission: true` (an allow carries a platform-wide write key). */
  permissionIsWrite: boolean
  grantable: boolean
  neverGrantable: boolean
  needsServerChange: boolean
  serverChangeReason: OwnerServerChangeReason | null
}

function str(v: unknown): string {
  return v == null ? '' : String(v).trim()
}

function bool(v: unknown): boolean {
  return v === true
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function nullableStr(v: unknown): string | null {
  const s = str(v)
  return s ? s : null
}

const RISK_LEVELS: readonly PageAccessRiskLevel[] = ['SAFE_DELEGATABLE', 'ADMIN_ONLY', 'SYSTEM_PROTECTED']

function asRiskLevel(v: unknown): PageAccessRiskLevel {
  const s = str(v)
  return (RISK_LEVELS as readonly string[]).includes(s) ? (s as PageAccessRiskLevel) : 'ADMIN_ONLY'
}

export function ownerGrantFromUnknown(raw: unknown): OwnerGrant | null {
  const o = asRecord(raw)
  if (!o) return null
  const pageKey = str(o.page_key)
  if (!pageKey) return null
  const audience = str(o.audience)
  return {
    pageKey,
    labelAr: str(o.label_ar),
    audience: audience === 'member' || audience === 'leader' ? audience : null,
    state: str(o.state) === 'deny' ? 'deny' : 'allow',
    requiredPermission: nullableStr(o.required_permission),
    permissionIsWrite: bool(o.permission_is_write),
    permissionHolder: bool(o.permission_holder),
    effective: bool(o.effective),
    reason: nullableStr(o.reason),
    grantedAt: nullableStr(o.granted_at),
  }
}

/** A grant list from any payload field; anything malformed is dropped, an absent field is an empty list. */
export function ownerGrantList(raw: unknown): OwnerGrant[] {
  if (!Array.isArray(raw)) return []
  return raw.map(ownerGrantFromUnknown).filter((g): g is OwnerGrant => g != null)
}

export function ownerCatalogPageFromUnknown(raw: unknown): OwnerCatalogPage | null {
  const o = asRecord(raw)
  if (!o) return null
  const key = str(o.key)
  if (!key) return null
  const reason = str(o.server_change_reason)
  return {
    key,
    labelAr: str(o.label_ar),
    category: str(o.category) as PageAccessCategoryKey,
    categoryLabelAr: str(o.category_label_ar),
    riskLevel: asRiskLevel(o.risk_level),
    protected: bool(o.protected),
    permissionHolder: bool(o.permission_holder),
    requiredPermission: nullableStr(o.required_permission),
    permissionIsWrite: bool(o.permission_is_write),
    grantable: bool(o.grantable),
    neverGrantable: bool(o.never_grantable),
    needsServerChange: bool(o.needs_server_change),
    serverChangeReason: reason === 'role_list' || reason === 'server_rule' ? reason : null,
  }
}

/** The subject path; a role is addressed by its name (slug), which is encoded like any other path segment. */
function subjectPath(type: OwnerGrantSubjectType, id: number | string): string {
  return `/admin/owner-page-grants/${type}/${encodeURIComponent(String(id))}`
}

function grantsFromResponse(payload: unknown): OwnerGrant[] {
  const d = asRecord(unwrapData<unknown>(payload)) ?? {}
  return ownerGrantList(d.grants)
}

/** GET /admin/owner-page-grants/catalog */
export async function fetchOwnerGrantCatalog(): Promise<OwnerCatalogPage[]> {
  const res = await apiClient.get<unknown>('/admin/owner-page-grants/catalog', silent)
  const d = asRecord(unwrapData<unknown>(res.data)) ?? {}
  if (!Array.isArray(d.pages)) return []
  return d.pages.map(ownerCatalogPageFromUnknown).filter((p): p is OwnerCatalogPage => p != null)
}

/** GET /admin/owner-page-grants/{type}/{id} */
export async function fetchOwnerGrants(type: OwnerGrantSubjectType, id: number | string): Promise<OwnerGrant[]> {
  const res = await apiClient.get<unknown>(subjectPath(type, id), silent)
  return grantsFromResponse(res.data)
}

export type OwnerGrantInput = {
  pageKey: string
  reason: string
  /** Departments only. */
  audience?: OwnerGrantAudience
  /** Users only. */
  state?: OwnerGrantState
  /** Required by the server for an allow on a `permissionIsWrite` page; sent only when true. */
  confirmWritePermission?: boolean
}

/** POST /admin/owner-page-grants/{type}/{id} — always confirmed explicitly; resolves to the subject's grants after the change. */
export async function grantOwnerPage(
  type: OwnerGrantSubjectType,
  id: number | string,
  input: OwnerGrantInput,
): Promise<OwnerGrant[]> {
  const body: Record<string, unknown> = { page_key: input.pageKey, reason: input.reason.trim(), confirm: true }
  if (input.audience) body.audience = input.audience
  if (input.state) body.state = input.state
  if (input.confirmWritePermission === true) body.confirm_write_permission = true
  const res = await apiClient.post<unknown>(subjectPath(type, id), body, silent)
  return grantsFromResponse(res.data)
}

export type OwnerRevokeInput = {
  pageKey: string
  reason: string
  audience?: OwnerGrantAudience
}

/** POST /admin/owner-page-grants/{type}/{id}/revoke — resolves to the subject's grants after the change. */
export async function revokeOwnerPage(
  type: OwnerGrantSubjectType,
  id: number | string,
  input: OwnerRevokeInput,
): Promise<OwnerGrant[]> {
  const body: Record<string, unknown> = { page_key: input.pageKey, reason: input.reason.trim() }
  if (input.audience) body.audience = input.audience
  const res = await apiClient.post<unknown>(`${subjectPath(type, id)}/revoke`, body, silent)
  return grantsFromResponse(res.data)
}

/**
 * The owner endpoints explain a refusal in Arabic in `message` on a 422 / 403 WITHOUT an `errors` object — that message is
 * shown as is. Anything else goes through the usual mapping, minus the raw `message` (Laravel's English lines such as
 * "The reason field is required." or "Unauthenticated."): field errors are translated, other statuses get the Arabic
 * status text.
 */
export function ownerGrantErrorMessage(error: unknown): string {
  const response = (error as { response?: { status?: unknown; data?: unknown } } | null)?.response
  const data = asRecord(response?.data)
  const status = Number(response?.status ?? 0)
  const message = str(data?.message)
  if ((status === 422 || status === 403) && message && !asRecord(data?.errors)) return message
  if (response && data && 'message' in data) {
    const { message: _raw, ...rest } = data
    void _raw
    return getApiErrorMessage({ ...(error as object), response: { ...response, data: rest } })
  }
  return getApiErrorMessage(error)
}

export const OWNER_REASON_MIN = 5
export const OWNER_REASON_MAX = 500

export function isValidOwnerReason(reason: string): boolean {
  const n = reason.trim().length
  return n >= OWNER_REASON_MIN && n <= OWNER_REASON_MAX
}
