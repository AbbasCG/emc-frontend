import apiClient from './axios'

/**
 * «صلاحيات أعضاء الإدارة» — typed client for /api/department-delegation/*.
 *
 * The SERVER decides everything shown on the page: which departments the viewer manages, the department's catalog, every
 * member's effective state and its sources, and above all `can_grant` / `can_revoke` / `blocked_reason_ar`. Nothing here
 * derives access from a role name. Errors carry an Arabic `message` and a `code`; callers show the message as-is.
 */

const silent = { skipErrorToast: true as const }

export type DelegationDepartment = {
  id: number
  name: string
  name_ar: string
  slug: string
  workflow_key: string | null
  catalog_count: number
}

export type DelegationDepartmentsResult = {
  manages_any_department: boolean
  departments: DelegationDepartment[]
}

export type DelegationCatalogItem = {
  key: string
  permission_id: number | null
  label_ar: string
  description_ar: string
  group: string
  origin: 'responsibility' | 'delegatable_config' | string
}

export type DelegationSourceType =
  | 'role_default'
  | 'central_grant'
  | 'central_deny'
  | 'legacy_delegation'
  | 'this_department'
  | 'other_department'

export type DelegationSource = {
  type: DelegationSourceType | string
  label_ar: string
  read_only: boolean
  granted_by: { id: number; name: string } | null
  granted_at: string | null
  department: { id: number; name_ar: string } | null
  live: boolean | null
}

export type DelegationDepartmentGrant = {
  live: boolean
  status_ar: string | null
  granted_by: { id: number; name: string } | null
  granted_at: string | null
}

export type DelegationMemberPermission = {
  key: string
  label_ar: string
  description_ar: string
  granted: boolean
  sources: DelegationSource[]
  department_grant: DelegationDepartmentGrant | null
  can_grant: boolean
  can_revoke: boolean
  blocked_reason_ar: string | null
}

export type DelegationMember = {
  id: number
  name: string
  email: string
  avatar_url: string | null
  role: string
  is_protected: boolean
  permissions: DelegationMemberPermission[]
}

export type DelegationFormerMember = {
  id: number
  name: string
  email: string
  permissions: { key: string; label_ar: string; granted_at: string | null }[]
}

export type DelegationMembersPage = {
  department: { id: number; name_ar: string; slug: string; workflow_key: string | null }
  catalog: DelegationCatalogItem[]
  catalog_note_ar: string
  members: DelegationMember[]
  former_members_with_grants: DelegationFormerMember[]
  meta: { current_page: number; last_page: number; per_page: number; total: number }
}

export type DelegationGrantResult = { message: string; created: boolean; member: DelegationMember | null }
export type DelegationRevokeResult = { message: string; removed: boolean; member: DelegationMember | null }

// ── Normalizers: a missing or null field never crashes the page ─────────────────────────────────────────────────────

type Rec = Record<string, unknown>

function rec(v: unknown): Rec | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : null
}

function str(v: unknown): string {
  return v == null ? '' : String(v)
}

function optStr(v: unknown): string | null {
  const s = str(v).trim()
  return s === '' ? null : s
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function bool(v: unknown): boolean {
  return v === true || v === 1 || v === '1'
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

function person(v: unknown): { id: number; name: string } | null {
  const r = rec(v)
  return r ? { id: num(r.id), name: str(r.name) } : null
}

function department(v: unknown): DelegationDepartment {
  const r = rec(v) ?? {}
  return {
    id: num(r.id),
    name: str(r.name),
    name_ar: str(r.name_ar),
    slug: str(r.slug),
    workflow_key: optStr(r.workflow_key),
    catalog_count: num(r.catalog_count),
  }
}

function source(v: unknown): DelegationSource {
  const r = rec(v) ?? {}
  const dept = rec(r.department)
  return {
    type: str(r.type),
    label_ar: str(r.label_ar),
    read_only: bool(r.read_only),
    granted_by: person(r.granted_by),
    granted_at: optStr(r.granted_at),
    department: dept ? { id: num(dept.id), name_ar: str(dept.name_ar) } : null,
    live: r.live == null ? null : bool(r.live),
  }
}

function departmentGrant(v: unknown): DelegationDepartmentGrant | null {
  const r = rec(v)
  if (!r) return null
  return {
    live: bool(r.live),
    status_ar: optStr(r.status_ar),
    granted_by: person(r.granted_by),
    granted_at: optStr(r.granted_at),
  }
}

function memberPermission(v: unknown): DelegationMemberPermission {
  const r = rec(v) ?? {}
  return {
    key: str(r.key),
    label_ar: str(r.label_ar),
    description_ar: str(r.description_ar),
    granted: bool(r.granted),
    sources: arr(r.sources).map(source),
    department_grant: departmentGrant(r.department_grant),
    can_grant: bool(r.can_grant),
    can_revoke: bool(r.can_revoke),
    blocked_reason_ar: optStr(r.blocked_reason_ar),
  }
}

export function normalizeDelegationMember(v: unknown): DelegationMember {
  const r = rec(v) ?? {}
  return {
    id: num(r.id),
    name: str(r.name),
    email: str(r.email),
    avatar_url: optStr(r.avatar_url),
    role: str(r.role),
    is_protected: bool(r.is_protected),
    permissions: arr(r.permissions).map(memberPermission),
  }
}

function formerMember(v: unknown): DelegationFormerMember {
  const r = rec(v) ?? {}
  return {
    id: num(r.id),
    name: str(r.name),
    email: str(r.email),
    permissions: arr(r.permissions).map((p) => {
      const pr = rec(p) ?? {}
      return { key: str(pr.key), label_ar: str(pr.label_ar), granted_at: optStr(pr.granted_at) }
    }),
  }
}

function catalogItem(v: unknown): DelegationCatalogItem {
  const r = rec(v) ?? {}
  return {
    key: str(r.key),
    permission_id: r.permission_id == null ? null : num(r.permission_id),
    label_ar: str(r.label_ar),
    description_ar: str(r.description_ar),
    group: str(r.group),
    origin: str(r.origin),
  }
}

function dataOf(payload: unknown): Rec {
  const r = rec(payload)
  return rec(r?.data) ?? {}
}

// ── Endpoints ──────────────────────────────────────────────────────────────────────────────────────────────────────

export async function fetchDelegationDepartments(): Promise<DelegationDepartmentsResult> {
  const res = await apiClient.get<unknown>('/department-delegation/departments', silent)
  const d = dataOf(res.data)
  return {
    manages_any_department: bool(d.manages_any_department),
    departments: arr(d.departments).map(department),
  }
}

export async function fetchDelegationMembers(
  departmentId: number,
  params: { search?: string; page?: number; perPage?: number } = {},
): Promise<DelegationMembersPage> {
  const query: Record<string, string | number> = {}
  if (params.search?.trim()) query.search = params.search.trim()
  if (params.page) query.page = params.page
  if (params.perPage) query.per_page = params.perPage

  const res = await apiClient.get<unknown>(`/department-delegation/departments/${departmentId}/members`, {
    ...silent,
    params: query,
  })
  const d = dataOf(res.data)
  const dept = rec(d.department) ?? {}
  const meta = rec(d.meta) ?? {}
  return {
    department: {
      id: num(dept.id, departmentId),
      name_ar: str(dept.name_ar),
      slug: str(dept.slug),
      workflow_key: optStr(dept.workflow_key),
    },
    catalog: arr(d.catalog).map(catalogItem),
    catalog_note_ar: str(d.catalog_note_ar),
    members: arr(d.members).map(normalizeDelegationMember),
    former_members_with_grants: arr(d.former_members_with_grants).map(formerMember),
    meta: {
      current_page: Math.max(1, num(meta.current_page, 1)),
      last_page: Math.max(1, num(meta.last_page, 1)),
      per_page: num(meta.per_page, params.perPage ?? 10),
      total: num(meta.total),
    },
  }
}

export async function grantMemberPermission(
  departmentId: number,
  memberId: number,
  permissionKey: string,
  reason?: string,
): Promise<DelegationGrantResult> {
  const body: Record<string, string> = { permission_key: permissionKey }
  if (reason?.trim()) body.reason = reason.trim()
  const res = await apiClient.post<unknown>(
    `/department-delegation/departments/${departmentId}/members/${memberId}/grant`,
    body,
    silent,
  )
  const top = rec(res.data) ?? {}
  const d = dataOf(res.data)
  return {
    message: str(top.message),
    created: bool(d.created),
    member: rec(d.member) ? normalizeDelegationMember(d.member) : null,
  }
}

export async function revokeMemberPermission(
  departmentId: number,
  memberId: number,
  permissionKey: string,
): Promise<DelegationRevokeResult> {
  const res = await apiClient.post<unknown>(
    `/department-delegation/departments/${departmentId}/members/${memberId}/revoke`,
    { permission_key: permissionKey },
    silent,
  )
  const top = rec(res.data) ?? {}
  const d = dataOf(res.data)
  return {
    message: str(top.message),
    removed: bool(d.removed),
    member: rec(d.member) ? normalizeDelegationMember(d.member) : null,
  }
}
