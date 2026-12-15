import axios from 'axios'
import apiClient from '@/api/axios'
import { getApiErrorMessage } from '@/api/apiErrors'
import { unwrapData } from '@/api/unwrap'
import type { Course } from '@/types'

const silent = { skipErrorToast: true as const }

function coerceList(payload: unknown, keys: string[]): unknown[] {
  const inner = unwrapData<unknown>(payload)
  if (Array.isArray(inner)) return inner
  if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
    const o = inner as Record<string, unknown>
    for (const k of keys) {
      const v = o[k]
      if (Array.isArray(v)) return v
    }
  }
  return []
}

// ---------------------------------------------------------------------------
// Admin registrations index (for per-course counts & “new” KPIs)
// ---------------------------------------------------------------------------

export type AdminRegistrationRow = {
  id: number
  course_id: number
  created_at?: string | null
  status?: string | null
}

function normalizeAdminRegistration(raw: unknown): AdminRegistrationRow | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const nested =
    o.course && typeof o.course === 'object' && !Array.isArray(o.course) ? (o.course as Record<string, unknown>) : null
  const id = Number(o.id ?? o.registration_id)
  const course_id = Number(o.course_id ?? nested?.id ?? o.courseId)
  if (!Number.isFinite(id) || !Number.isFinite(course_id)) return null
  const created = o.created_at ?? o.registered_at ?? o.enrolled_at ?? o.createdAt
  return {
    id,
    course_id,
    created_at: created != null && String(created).trim() !== '' ? String(created) : null,
    status: o.status != null ? String(o.status) : null,
  }
}

/**
 * Tries common admin / catalog registration list endpoints. Returns [] if none respond.
 */
export async function fetchAdminRegistrationsIndex(): Promise<AdminRegistrationRow[]> {
  const paths = ['/admin/registrations', '/registrations']
  for (const path of paths) {
    try {
      const res = await apiClient.get<unknown>(path, silent)
      const rows = coerceList(res.data, ['data', 'registrations', 'items']).map(normalizeAdminRegistration).filter(
        (x): x is AdminRegistrationRow => x != null,
      )
      if (rows.length > 0 || paths.indexOf(path) === paths.length - 1) return rows
    } catch {
      /* try next */
    }
  }
  return []
}

export function countRegistrationsByCourse(rows: AdminRegistrationRow[]): Map<number, number> {
  const m = new Map<number, number>()
  for (const r of rows) {
    m.set(r.course_id, (m.get(r.course_id) ?? 0) + 1)
  }
  return m
}

/** Registrations created in the last `days` (requires parseable created_at). */
export function countNewRegistrations(rows: AdminRegistrationRow[], days = 7): number {
  const cutoff = Date.now() - days * 86_400_000
  let n = 0
  for (const r of rows) {
    if (!r.created_at) continue
    const t = Date.parse(r.created_at)
    if (Number.isFinite(t) && t >= cutoff) n += 1
  }
  return n
}

// ---------------------------------------------------------------------------
// Active courses list — for course-select dropdowns across admin LMS forms
// ---------------------------------------------------------------------------

export type ActiveCourseOption = {
  id: number
  title: string
  instructor_name: string | null
  status: string | null
}

export async function fetchActiveCourses(): Promise<ActiveCourseOption[]> {
  try {
    const res = await apiClient.get<unknown>('/admin/courses', {
      params: { per_page: 300 },
      ...silent,
    })
    const raw = unwrapData<unknown>(res.data)
    const list: unknown[] = Array.isArray(raw)
      ? raw
      : Array.isArray((raw as Record<string, unknown>)?.data)
        ? ((raw as Record<string, unknown>).data as unknown[])
        : []
    return list
      .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
      .map((r) => {
        const instr =
          r.instructor && typeof r.instructor === 'object'
            ? (r.instructor as Record<string, unknown>)
            : null
        const instrUser =
          instr?.user && typeof instr.user === 'object'
            ? (instr.user as Record<string, unknown>)
            : null
        const instructor_name =
          (instrUser?.name as string | null) ??
          (instr?.name as string | null) ??
          (r.instructor_name as string | null) ??
          null
        return {
          id: Number(r.id),
          title: String(r.title ?? r.name ?? ''),
          instructor_name,
          status: (r.status as string | null) ?? null,
        }
      })
      .filter((c) => c.id > 0 && c.title)
  } catch {
    return []
  }
}

// ---------------------------------------------------------------------------
// Course upsert + instructor assignment (multiple backend conventions)
// ---------------------------------------------------------------------------

/** Payload for POST/PUT /api/admin/courses — field names match Laravel AdminCourseController validation */
export type CourseUpsertPayload = {
  title: string
  slug?: string
  description?: string
  short_description?: string
  type: 'free' | 'paid'
  price?: number | string
  is_free?: boolean
  is_online?: boolean
  location?: string | null
  capacity?: number | null
  status?: 'draft' | 'published' | 'archived'
  registration_open?: boolean
  start_date?: string | null
  end_date?: string | null
  study_time?: string | null
  study_days?: string | null
  meeting_link?: string | null
  location_type?: string | null
  /** live | self_paced | blended; a workshop / one-session program is always sent as live. */
  learning_format?: 'live' | 'self_paced' | 'blended' | null
  instructor_id?: number | null
  track_id?: number | null
  department_id?: number | null
  program_type?: 'course' | 'workshop' | 'one_session' | 'full_program' | null
  session_format?: 'online' | 'offline' | 'hybrid' | 'workshop_single_session' | null
  course_image?: string | null
  duration?: string | null
  training_hours?: number | null
  target_audience?: string | null
  language?: string | null
  level?: string | null
  certificate?: string | null
  end_time?: string | null
  learning_outcomes?: string[]
  requirements?: string[]
  curriculum_topics?: string[]
  keywords?: string[]
  notes?: string | null
  /** Laravel may expect this alias alongside `location_type` */
  delivery_type?: string | null
  start_time?: string | null
  /** Related titles — plain strings; persisted as course_features rows on backend */
  features?: string[]
  requires_placement_test?: boolean
  /** Set to a learning path ID to assign this course to that path, or null to remove from any path */
  learning_path_id?: number | null
  /** Optional WhatsApp community link — must start with https://chat.whatsapp.com/ */
  whatsapp_community_url?: string | null
  requires_registration_code?: boolean
  registration_code?: string | null
  /** Create only: the workshop request this program was drafted from (the server checks the user may view it). */
  source_workshop_request_id?: number
}

function unwrapCourse(res: unknown): Course {
  const data = unwrapData<unknown>(res)
  return (data && typeof data === 'object' ? data : res) as Course
}

async function adminCourseRequest(
  run: () => Promise<{ data: unknown }>,
  context: string,
): Promise<Course> {
  try {
    const res = await run()
    return unwrapCourse(res.data)
  } catch (e) {
    if (axios.isAxiosError(e) && import.meta.env.DEV) {
      console.error(`[${context}]`, e.response?.status, e.response?.data)
    }
    throw e
  }
}

async function firstSuccessfulCourseRequest(
  builders: Array<() => Promise<{ data: unknown }>>,
): Promise<Course> {
  let lastErr: unknown
  for (const b of builders) {
    try {
      const res = await b()
      return unwrapCourse(res.data)
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(getApiErrorMessage(lastErr))
}

function appendScalar(fd: FormData, key: string, value: unknown) {
  if (value === undefined || value === null) return
  if (typeof value === 'boolean') {
    fd.append(key, value ? '1' : '0')
    return
  }
  if (typeof value === 'number' && !Number.isNaN(value)) {
    fd.append(key, String(value))
    return
  }
  if (typeof value === 'string') {
    if (value === '') return
    fd.append(key, value)
  }
}

function appendStringArray(fd: FormData, key: string, values: string[] | undefined) {
  if (!values?.length) return
  values.forEach((item, i) => {
    if (item.trim()) fd.append(`${key}[${i}]`, item)
  })
}

/**
 * Drop nullish, empty strings, NaN numbers, whitespace-only arrays, and coerce `status` so Laravel only sees `draft` | `published` | `archived`.
 */
export function sanitizeCoursePayload(payload: CourseUpsertPayload): CourseUpsertPayload {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(payload) as [keyof CourseUpsertPayload, unknown][]) {
    if (v === undefined) continue
    // Keep learning_path_id even when null (null = intentional removal from path)
    if (v === null && k !== 'learning_path_id') continue
    if (typeof v === 'number' && Number.isNaN(v)) continue
    if (typeof v === 'string' && v.trim() === '') continue
    if (Array.isArray(v)) {
      const cleaned = v
        .map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
        .filter((item) => item !== '')
      if (cleaned.length === 0) continue
      out[k as string] = cleaned
      continue
    }
    out[k as string] = v
  }

  if (typeof out.training_hours === 'number' && Number.isFinite(out.training_hours)) {
    out.training_hours = Math.round(out.training_hours)
  }

  const allowedStatus = new Set(['draft', 'published', 'archived'])
  const st = out.status
  if (typeof st === 'string') {
    const s = st.toLowerCase().trim()
    out.status = allowedStatus.has(s) ? s : 'draft'
  }

  return out as CourseUpsertPayload
}

function courseToFormData(payload: CourseUpsertPayload, imageFile: File): FormData {
  const fd = new FormData()
  const { features, learning_outcomes, requirements, curriculum_topics, keywords, ...rest } = payload
  const flat = rest as Record<string, unknown>
  for (const [key, value] of Object.entries(flat)) {
    /** Never duplicate `course_image` as scalar when file is appended below */
    if (key === 'course_image') continue
    appendScalar(fd, key, value)
  }
  appendStringArray(fd, 'features', features)
  appendStringArray(fd, 'learning_outcomes', learning_outcomes)
  appendStringArray(fd, 'requirements', requirements)
  appendStringArray(fd, 'curriculum_topics', curriculum_topics)
  appendStringArray(fd, 'keywords', keywords)
  fd.append('course_image', imageFile)
  return fd
}

export type UpsertCourseOptions = {
  /** Send as multipart — use when uploading a cover image file */
  imageFile?: File | null
}

/** Update an existing course via PUT /api/admin/courses/{id} only. */
export async function updateCourse(
  courseId: number,
  payload: CourseUpsertPayload,
  options?: UpsertCourseOptions,
): Promise<Course> {
  const enriched: CourseUpsertPayload = {
    ...payload,
    delivery_type: payload.delivery_type ?? payload.location_type ?? null,
  }
  const body = sanitizeCoursePayload(enriched)

  if (import.meta.env.DEV) {
    if (options?.imageFile) {
      console.log('[admin.course.update]', courseId, {
        ...(body as object),
        course_image: `[multipart File: ${options.imageFile.name}]`,
      })
    } else {
      console.log('[admin.course.update]', courseId, body)
    }
  }

  const imageFile = options?.imageFile ?? null
  if (imageFile) {
    const fd = courseToFormData(body, imageFile)
    fd.append('_method', 'PUT')
    return adminCourseRequest(
      () => apiClient.post<unknown>(`/admin/courses/${courseId}`, fd, { skipErrorToast: true }),
      'admin.course.update',
    )
  }

  return adminCourseRequest(
    () => apiClient.put<unknown>(`/admin/courses/${courseId}`, body, { skipErrorToast: true }),
    'admin.course.update',
  )
}

/** Create or update a course/program/workshop row. JSON by default; multipart when `imageFile` is set. */
export async function upsertCourse(
  payload: CourseUpsertPayload,
  courseId?: number,
  options?: UpsertCourseOptions,
): Promise<Course> {
  if (courseId != null) {
    return updateCourse(courseId, payload, options)
  }

  const imageFile = options?.imageFile ?? null
  const enriched: CourseUpsertPayload = {
    ...payload,
    delivery_type: payload.delivery_type ?? payload.location_type ?? null,
  }
  const body = sanitizeCoursePayload(enriched)

  if (import.meta.env.DEV) {
    if (imageFile) {
      console.log('[admin.course.create]', {
        ...(body as object),
        course_image: `[multipart File: ${imageFile.name}]`,
      })
    } else {
      console.log('[admin.course.create]', body)
    }
  }

  if (imageFile) {
    const fd = courseToFormData(body, imageFile)
    return adminCourseRequest(
      () => apiClient.post<unknown>('/admin/courses', fd, { skipErrorToast: true }),
      'admin.course.create',
    )
  }

  return adminCourseRequest(
    () => apiClient.post<unknown>('/admin/courses', body, { skipErrorToast: true }),
    'admin.course.create',
  )
}

/** Enriched admin course detail from GET /admin/courses/{id} */
export type AdminCourseDetail = Course & {
  /** The workshop request this program was drafted from; sent only to a viewer allowed to see that request. */
  source_workshop_request?: { id: number; program_name?: string | null } | null
  is_published?: boolean
  students_count?: number
  sessions_count?: number
  assignments_count?: number
  materials_count?: number
  average_progress?: number
  computed_duration_label?: string | null
  hours_count?: number | null
  created_at?: string | null
  updated_at?: string | null
  registration_status?: string | null
  certificate_available?: boolean
  attendance_summary?: {
    present_count: number
    total: number
    present_pct: number
  }
  category?: string | null
  sessions?: Array<{
    id: number
    title: string | null
    session_date: string | null
    start_time: string | null
    status: string
    meeting_url: string | null
  }>
  assignments?: Array<{
    id: number
    title: string
    due_date: string | null
    status: string | null
    created_at: string | null
  }>
  materials?: Array<{ id: number; title: string; type: string | null }>
  registrations?: Array<{
    id: number
    student: string | null
    email: string | null
    status: string
    submitted_at: string | null
  }>
}

/** The source request of an admin course detail, when the server sent a usable one (else null). */
export function sourceWorkshopRequestOf(detail: unknown): { id: number; programName: string } | null {
  if (typeof detail !== 'object' || detail === null) return null
  const raw = (detail as { source_workshop_request?: unknown }).source_workshop_request
  if (typeof raw !== 'object' || raw === null) return null
  const id = Number((raw as { id?: unknown }).id)
  if (!Number.isInteger(id) || id <= 0) return null
  const name = (raw as { program_name?: unknown }).program_name
  return { id, programName: typeof name === 'string' ? name.trim() : '' }
}

export async function fetchAdminCourseDetail(courseId: number): Promise<AdminCourseDetail> {
  return firstSuccessfulCourseRequest([
    () => apiClient.get<unknown>(`/admin/courses/${courseId}`, silent),
    () => apiClient.get<unknown>(`/courses/${courseId}`, silent),
  ]) as Promise<AdminCourseDetail>
}

export async function deleteCourse(courseId: number): Promise<void> {
  try {
    await apiClient.delete(`/admin/courses/${courseId}`, silent)
  } catch (e) {
    if (axios.isAxiosError(e) && import.meta.env.DEV) {
      console.error('[admin.course.delete]', e.response?.status, e.response?.data)
    }
    throw e instanceof Error ? e : new Error(getApiErrorMessage(e))
  }
}

/**
 * Attach `instructors.id` to a course (`courses.instructor_id`).
 * Prefer dedicated admin route — attempts are silent so Axios does not toast each 404/405 while probing fallbacks.
 */
export async function assignInstructorToCourse(courseId: number, instructorId: number): Promise<void> {
  const body = { instructor_id: instructorId }
  /** No trailing slashes; only admin-scoped URLs (avoid public `/courses/` which triggers wrong handlers / 405 toasts). */
  const attempts: Array<() => Promise<unknown>> = [
    () => apiClient.post(`/admin/courses/${courseId}/assign-instructor`, body, silent),
    () => apiClient.patch(`/admin/courses/${courseId}`, body, silent),
    () => apiClient.put(`/admin/courses/${courseId}`, body, silent),
  ]
  let last: unknown
  for (const run of attempts) {
    try {
      await run()
      return
    } catch (e) {
      last = e
      if (axios.isAxiosError(e) && import.meta.env.DEV) {
        console.log(e.config?.method, e.config?.url, e.response?.status, e.response?.data)
      }
    }
  }
  throw last instanceof Error ? last : new Error(getApiErrorMessage(last))
}

export async function patchCourseSchedule(
  courseId: number,
  body: {
    start_date?: string | null
    end_date?: string | null
    study_time?: string | null
    meeting_link?: string | null
  },
): Promise<Course> {
  return adminCourseRequest(
    () => apiClient.patch<unknown>(`/admin/courses/${courseId}`, body, silent),
    'admin.course.patchSchedule',
  )
}

export async function patchCoursePublishState(courseId: number, isPublished: boolean): Promise<Course> {
  return adminCourseRequest(
    () =>
      apiClient.patch<unknown>(
        `/admin/courses/${courseId}`,
        { is_published: isPublished, status: isPublished ? 'published' : 'draft' },
        silent,
      ),
    'admin.course.patchPublish',
  )
}

export async function patchCourseStatus(courseId: number, status: 'draft' | 'published' | 'archived'): Promise<Course> {
  return adminCourseRequest(
    () => apiClient.patch<unknown>(`/admin/courses/${courseId}`, { status }, silent),
    'admin.course.patchStatus',
  )
}

// ---------------------------------------------------------------------------
// Departments (for form select)
// ---------------------------------------------------------------------------

export type OpsDepartmentOption = { id: number; name: string }

// ---------------------------------------------------------------------------
// Course students — manual enrollment, participant list, unenroll
// ---------------------------------------------------------------------------

export type CourseParticipant = {
  registration_id: number
  status: string
  registered_at: string | null
  user_id: number | null
  name: string
  email: string
  phone: string | null
  has_account: boolean
  avatar_url: string | null
  progress_status: string | null
  progress_pct: number
}

export type CourseStudentsMeta = {
  total: number
  current_page: number
  last_page: number
  per_page: number
}

export type CourseStudentsParams = {
  search?: string
  status?: string
  per_page?: number
  page?: number
}

export async function fetchCourseStudents(
  courseId: number,
  params?: CourseStudentsParams,
): Promise<{ data: CourseParticipant[]; meta: CourseStudentsMeta }> {
  const res = await apiClient.get<unknown>(`/admin/courses/${courseId}/students`, { params, ...silent })
  const raw = (res.data ?? {}) as Record<string, unknown>
  const data = (Array.isArray(raw.data) ? raw.data : []) as CourseParticipant[]
  const meta = (raw.meta ?? { total: data.length, current_page: 1, last_page: 1, per_page: 50 }) as CourseStudentsMeta
  return { data, meta }
}

export type AddStudentPayload = {
  user_id?: number
  email?: string
  full_name?: string
  phone?: string
  status?: string
}

export async function addStudentToCourse(
  courseId: number,
  data: AddStudentPayload,
): Promise<CourseParticipant> {
  const res = await apiClient.post<unknown>(`/admin/courses/${courseId}/students`, data, silent)
  const raw = (res.data ?? {}) as Record<string, unknown>
  return (raw.data ?? raw) as CourseParticipant
}

export async function removeStudentFromCourse(courseId: number, userId: number): Promise<string> {
  const res = await apiClient.delete<unknown>(`/admin/courses/${courseId}/students/${userId}`, silent)
  const raw = (res.data ?? {}) as Record<string, unknown>
  return typeof raw.message === 'string' ? raw.message : 'تمت إزالة الطالب من الدورة وإلغاء تسجيله بنجاح'
}

// ---------------------------------------------------------------------------
// Departments (for form select)
// ---------------------------------------------------------------------------

export async function fetchDepartmentOptions(): Promise<OpsDepartmentOption[]> {
  try {
    const res = await apiClient.get<unknown>('/operations/departments', silent)
    const list = coerceList(res.data, ['data', 'departments', 'items'])
    const out: OpsDepartmentOption[] = []
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue
      const o = raw as Record<string, unknown>
      const id = Number(o.id)
      if (!Number.isFinite(id)) continue
      const name = String(o.name ?? o.title ?? o.slug ?? `إدارة ${id}`)
      out.push({ id, name })
    }
    return out
  } catch {
    return []
  }
}
