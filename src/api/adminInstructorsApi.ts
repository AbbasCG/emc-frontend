import axios from 'axios'
import apiClient from '@/api/axios'
import { unwrapData } from '@/api/unwrap'
import { getApiErrorMessage } from '@/api/apiErrors'

const silent = { skipErrorToast: true as const }

/** Upper bound on directory pages read in one load (200 per page). */
const MAX_DIRECTORY_PAGES = 20

/** Normalized instructors table row (+ optional nested `user`) — GET /api/admin/instructors */
export type AdminInstructorDirectoryRow = {
  /** instructors.id — use for course `instructor_id` */
  id: number
  user_id: number | null
  /** Duplicate of instructors.id for legacy UI/links */
  instructor_id: number
  has_instructor_profile: boolean
  name: string
  email: string
  phone?: string | null
  role: string
  is_active: boolean
  title?: string | null
  bio?: string | null
  expertise: string[]
  avatar_url?: string | null
  instructor_image_url?: string | null
  /** Every program assigned to the instructor, any status (workshops included). */
  assigned_courses_count: number
  /** The assigned programs that are workshops (the /workshops rule), any status; null from an older server. */
  assigned_workshops_count: number | null
  /** Public non-workshop programs (/courses), as the public directory counts them; null from an older server. */
  courses_count: number | null
  /** Public workshops (/workshops), as the public directory counts them; null from an older server. */
  workshops_count: number | null
  /** Workshop sessions (what an older server sent as `workshops_count`). */
  workshop_sessions_count: number
  /**
   * «مدرب المعهد الإنجليزي»: the override, else from the courses. null = UNKNOWN: the server did not send it (GET /api/hr/instructors,
   * an older server), never read as «عام».
   */
  is_english_instructor: boolean | null
  /** The admin's choice: true / false, or null = decided by the courses. */
  english_override: boolean | null
  /** What decided `is_english_instructor`; null from an older server. */
  english_source: 'manual' | 'courses' | null
  last_login_at?: string | null
  last_activity_at?: string | null
}

/** Course assignment picker — id is instructors.id */
export type AdminInstructorOption = {
  id: number
  name: string
  email: string
  avatar_url?: string | null
  role?: string | null
}

function asRecord(o: unknown): Record<string, unknown> | null {
  return o && typeof o === 'object' ? (o as Record<string, unknown>) : null
}

/** Pull array from Laravel / mixed shapes — no role or “complete profile” filtering */
function extractInstructorsArray(payload: unknown): unknown[] {
  const fromNode = (node: unknown): unknown[] | null => {
    if (Array.isArray(node)) return node
    const obj = asRecord(node)
    if (!obj) return null

    const d = obj.data
    const instructors = obj.instructors

    if (Array.isArray(d)) return d
    if (Array.isArray(instructors)) return instructors

    const inner = asRecord(d)
    if (inner) {
      if (Array.isArray(inner.data)) return inner.data
      if (Array.isArray(inner.instructors)) return inner.instructors
    }
    return null
  }

  const first = fromNode(payload)
  if (first) return first

  const lifted = unwrapData(payload)
  if (lifted !== payload) {
    const second = fromNode(lifted)
    if (second) return second
  }

  return []
}

function nestedUser(raw: Record<string, unknown>): Record<string, unknown> | null {
  const u = raw.user
  return asRecord(u)
}

function str(v: unknown, fallback = ''): string {
  if (v == null || v === false) return fallback
  return String(v).trim()
}

function coerceUserId(raw: unknown): number | null {
  if (raw == null || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

function countOrNull(raw: unknown): number | null {
  if (raw == null || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function coerceBool(raw: unknown, fallback: boolean): boolean {
  if (raw === true || raw === 1 || raw === '1') return true
  if (raw === false || raw === 0 || raw === '0') return false
  return fallback
}

/** One instructors-table record (do not drop rows for missing images, counts, bio, role, …) */
function normalizeDirectoryRow(raw: unknown): AdminInstructorDirectoryRow | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const user = nestedUser(o)

  const id = Number(o.id)
  if (!Number.isFinite(id) || id <= 0) return null

  const user_id = coerceUserId(o.user_id ?? user?.id)

  const name =
    str(o.name) ||
    str(user?.name) ||
    'مدرب غير مسمى'

  const email = str(o.email) || str(user?.email)
  const phone = str(o.phone) || str(user?.phone)
  const title = str(o.title) || 'مدرب'
  const bio = str(o.bio) || ''

  const imageCandidate =
    str(o.image) ||
    str(user?.profile_photo_url) ||
    str(o.avatar_url) ||
    str(o.photo_url) ||
    str(o.profile_photo_url) ||
    str(user?.avatar_url)

  const img = imageCandidate || null

  const expertiseRaw = o.expertise
  let expertise: string[] = []
  if (Array.isArray(expertiseRaw)) {
    expertise = expertiseRaw.map((x) => String(x).trim()).filter(Boolean)
  }

  const role = str(o.role) || str(user?.role) || 'instructor'
  const is_active = coerceBool(o.is_active, coerceBool(user?.is_active, true))

  return {
    id,
    user_id,
    instructor_id: id,
    has_instructor_profile: true,
    name,
    email,
    phone: phone || null,
    role,
    is_active,
    title,
    bio: bio || null,
    expertise,
    avatar_url: img,
    instructor_image_url: img,
    ...counts(o),
    ...english(o),
    last_login_at: o.last_login_at != null ? String(o.last_login_at) : null,
    last_activity_at: o.last_activity_at != null ? String(o.last_activity_at) : null,
  }
}

/**
 * The counts of an admin row. The current server sends the public split (`courses_count` / `workshops_count`), the assigned workshops and
 * `workshop_sessions_count`; an older one sent only `assigned_courses_count` and `workshops_count` meaning workshop SESSIONS, so that old
 * field is read as sessions and the public split stays unknown (null).
 */
function counts(o: Record<string, unknown>) {
  const current = 'assigned_workshops_count' in o || 'workshop_sessions_count' in o
  return {
    assigned_courses_count: Number(o.assigned_courses_count ?? (current ? 0 : o.courses_count) ?? 0) || 0,
    assigned_workshops_count: current ? countOrNull(o.assigned_workshops_count) : null,
    courses_count: current ? countOrNull(o.courses_count) : null,
    workshops_count: current ? countOrNull(o.workshops_count) : null,
    workshop_sessions_count: Number((current ? o.workshop_sessions_count : o.workshops_count) ?? 0) || 0,
  }
}

function english(o: Record<string, unknown>) {
  const override = o.english_override
  const source = o.english_source
  return {
    is_english_instructor: 'is_english_instructor' in o && o.is_english_instructor != null ? coerceBool(o.is_english_instructor, false) : null,
    english_override: override === true || override === 1 || override === '1' ? true : override === false || override === 0 || override === '0' ? false : null,
    english_source: source === 'manual' || source === 'courses' ? source : null,
  } as const
}

/** Assigned programs that are not workshops: all assigned minus the assigned workshops (null when the server does not split them). */
export function assignedNonWorkshopCount(row: Pick<AdminInstructorDirectoryRow, 'assigned_courses_count' | 'assigned_workshops_count'>): number | null {
  if (row.assigned_workshops_count == null) return null
  return Math.max(0, row.assigned_courses_count - row.assigned_workshops_count)
}

function pickMeta(payload: unknown, lifted: unknown): Record<string, unknown> {
  for (const node of [payload, lifted]) {
    const rec = asRecord(node)
    if (!rec?.meta || typeof rec.meta !== 'object' || Array.isArray(rec.meta)) continue
    return rec.meta as Record<string, unknown>
  }

  const rec = asRecord(lifted)
  const inner = rec ? asRecord(rec.data) : null
  if (inner?.meta && typeof inner.meta === 'object' && !Array.isArray(inner.meta)) {
    return inner.meta as Record<string, unknown>
  }
  return {}
}

export type InstructorDirectory = {
  rows: AdminInstructorDirectoryRow[]
  meta: { total: number; current_page: number; last_page: number; per_page: number }
}

/**
 * Instructor directory — GET /api/admin/instructors. Supports: `data`, `data.data`, `data.instructors`, nested
 * Laravel pagination. A failed request REJECTS so the page can tell "no instructors" from "could not load".
 * `scope: 'hr'` reads GET /api/hr/instructors (the HR manager's own endpoint; same row shape minus role,
 * expertise and last login, which the normalizer defaults).
 */
export async function fetchInstructorsDirectoryOrThrow(
  params?: { search?: string; status?: string },
  scope: 'admin' | 'hr' = 'admin',
): Promise<InstructorDirectory> {
  const rows: AdminInstructorDirectoryRow[] = []
  let metaRaw: Record<string, unknown> = {}
  // the server caps a page at 200: read every page (bounded) so the list, the filters and the KPIs cover all instructors
  for (let page = 1; page <= MAX_DIRECTORY_PAGES; page++) {
    const res = await apiClient.get<unknown>(scope === 'hr' ? '/hr/instructors' : '/admin/instructors', {
      ...silent,
      params: {
        per_page: 200,
        page,
        ...(params?.search?.trim() ? { search: params.search.trim() } : {}),
        ...(params?.status ? { status: params.status } : {}),
      },
    })

    const rawList = extractInstructorsArray(res.data)
    rows.push(...rawList.map(normalizeDirectoryRow).filter((x): x is AdminInstructorDirectoryRow => x != null))

    metaRaw = pickMeta(res.data, unwrapData(res.data))
    const last = Number(metaRaw.last_page ?? 1) || 1
    if (page >= last || rawList.length === 0) break
  }

  const seen = new Set<number>()
  const unique = rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)))

  return {
    rows: unique,
    meta: {
      total: Number(metaRaw.total ?? unique.length) || unique.length,
      current_page: 1,
      last_page: 1,
      per_page: unique.length,
    },
  }
}

/** Lenient variant for pickers/overviews that treat a failure as "nothing to show". */
export async function fetchAdminInstructorsDirectory(params?: { search?: string; status?: string }): Promise<InstructorDirectory> {
  try {
    return await fetchInstructorsDirectoryOrThrow(params)
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status !== 404 && import.meta.env.DEV) {
      console.warn('fetchAdminInstructorsDirectory:', getApiErrorMessage(e))
    }
    return {
      rows: [],
      meta: { total: 0, current_page: 1, last_page: 1, per_page: 0 },
    }
  }
}

/** All instructor records usable for assigns — each `id` is instructors.id */
export async function fetchAdminInstructors(): Promise<AdminInstructorOption[]> {
  const { rows } = await fetchAdminInstructorsDirectory()
  return rows.map((r) => ({
    id: r.instructor_id,
    name: r.name,
    email: r.email || '',
    avatar_url: r.avatar_url ?? r.instructor_image_url ?? null,
    role: r.role,
  }))
}

/** Roles that may set «مسار المدرب» (PATCH /api/admin/instructors/{user}); the server re-checks. */
const ENGLISH_OVERRIDE_ROLES = new Set(['admin', 'super_admin', 'tech_admin', 'department_manager', 'programs_manager'])

export function canSetInstructorTrack(viewer: { role?: string | null } | null | undefined): boolean {
  return Boolean(viewer?.role && ENGLISH_OVERRIDE_ROLES.has(viewer.role))
}

/** One admin row again (GET /api/admin/instructors/{user_id}), e.g. after «تلقائي» when the PATCH answer could not be read. */
export async function fetchAdminInstructorRow(userId: number): Promise<AdminInstructorDirectoryRow | null> {
  const res = await apiClient.get<unknown>(`/admin/instructors/${userId}`, silent)
  const body = asRecord(res.data)

  return normalizeDirectoryRow(body && 'data' in body ? body.data : res.data)
}

/**
 * «مسار المدرب»: `true` = English-institute instructor, `false` = general, `null` = automatic from the courses.
 * PATCH /api/admin/instructors/{user_id} → the updated admin row. Rejects on failure (the caller shows the message).
 */
export async function updateInstructorEnglishOverride(userId: number, englishOverride: boolean | null): Promise<AdminInstructorDirectoryRow | null> {
  const res = await apiClient.patch<unknown>(`/admin/instructors/${userId}`, { english_override: englishOverride }, silent)
  const body = asRecord(res.data)

  return normalizeDirectoryRow(body && 'data' in body ? body.data : res.data)
}
